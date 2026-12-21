package com.readest.native_tts

import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsSupertonicModelConfig
import java.io.File
import java.io.InputStream
import java.util.UUID
import java.util.concurrent.CancellationException
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream

private const val MAX_SUPERTONIC_EXTRACTED_BYTES = 512L * 1024L * 1024L

class SupertonicModelFiles(private val root: File) {
  val directory = File(root, SupertonicModelPin.DIR_NAME)

  fun installed(): Boolean {
    val verified = runCatching { File(directory, "verified").readText() }.getOrNull()
    if (verified != SupertonicModelPin.SHA256) return false
    return SupertonicModelPin.REQUIRED_FILES.all { name ->
      File(directory, name).let { it.isFile && it.length() > 0L }
    }
  }

  fun verify() {
    check(installed()) { "SUPERTONIC_MODEL_NOT_INSTALLED" }
  }

  fun install(
    input: InputStream,
    cancelled: () -> Boolean,
    onProgress: (phase: String, bytes: Long, total: Long) -> Unit = { _, _, _ -> },
  ) {
    check(root.mkdirs() || root.isDirectory)
    val archive = File(root, ".supertonic-${UUID.randomUUID()}.tar.bz2")
    val staging = File(root, ".supertonic-${UUID.randomUUID()}")
    try {
      var total = 0L
      onProgress("downloading", 0L, SupertonicModelPin.BYTES)
      archive.outputStream().use { out ->
        input.use { source ->
          val buffer = ByteArray(65536)
          while (true) {
            if (cancelled()) throw CancellationException()
            val count = source.read(buffer)
            if (count < 0) break
            total += count
            require(total <= SupertonicModelPin.BYTES) { "MODEL_ARCHIVE_SIZE" }
            out.write(buffer, 0, count)
            onProgress("downloading", total, SupertonicModelPin.BYTES)
          }
        }
      }
      onProgress("extracting", SupertonicModelPin.BYTES, SupertonicModelPin.BYTES)
      require(total == SupertonicModelPin.BYTES && fileSha(archive) == SupertonicModelPin.SHA256) {
        "MODEL_ARCHIVE_HASH"
      }
      check(staging.mkdir())
      val stagingCanonical = staging.canonicalPath + File.separator
      var extractedBytes = 0L
      TarArchiveInputStream(BZip2CompressorInputStream(archive.inputStream())).use { tar ->
        val buffer = ByteArray(65536)
        while (true) {
          if (cancelled()) throw CancellationException()
          val entry = tar.nextEntry ?: break
          if (entry.isSymbolicLink || entry.isLink) continue
          if (!entry.name.startsWith(SupertonicModelPin.PREFIX)) continue
          val rel = entry.name.removePrefix(SupertonicModelPin.PREFIX).trimEnd('/')
          if (rel.isEmpty()) continue
          require(!rel.startsWith("/") && rel.split('/').none { it == ".." }) {
            "INVALID_MODEL_ENTRY"
          }
          val target = File(staging, rel)
          require(target.canonicalPath.startsWith(stagingCanonical)) { "INVALID_MODEL_ENTRY" }
          if (entry.isDirectory) {
            check(target.mkdirs() || target.isDirectory) { "MODEL_EXTRACT_DIR_FAILED" }
            continue
          }
          if (!entry.isFile) continue
          target.parentFile?.let { parent ->
            check(parent.mkdirs() || parent.isDirectory) { "MODEL_EXTRACT_DIR_FAILED" }
          }
          target.outputStream().use { out ->
            while (true) {
              if (cancelled()) throw CancellationException()
              val count = tar.read(buffer)
              if (count < 0) break
              extractedBytes += count
              require(extractedBytes <= MAX_SUPERTONIC_EXTRACTED_BYTES) {
                "MODEL_EXTRACTED_SIZE"
              }
              out.write(buffer, 0, count)
            }
          }
        }
      }
      val hasFiles =
        SupertonicModelPin.REQUIRED_FILES.all { name ->
          File(staging, name).let { it.isFile && it.length() > 0L }
        }
      require(hasFiles) { "MODEL_FILES_MISSING" }
      onProgress("verifying", SupertonicModelPin.BYTES, SupertonicModelPin.BYTES)
      File(staging, "verified").writeText(SupertonicModelPin.SHA256)
      if (cancelled()) throw CancellationException()
      if (directory.exists() && runCatching { verify() }.isSuccess) return
      val previous = File(root, ".supertonic-prev-${UUID.randomUUID()}")
      if (directory.exists()) check(directory.renameTo(previous)) { "MODEL_REPAIR_FAILED" }
      if (!staging.renameTo(directory)) {
        if (previous.exists()) previous.renameTo(directory)
        error("MODEL_INSTALL_FAILED")
      }
      previous.deleteRecursively()
    } finally {
      archive.delete()
      staging.deleteRecursively()
    }
  }
}

// One engine is used serially. Never call JNI on the Android UI thread.
class SupertonicSynthesis(private val models: SupertonicModelFiles) : AutoCloseable {
  private var engine: OfflineTts? = null

  @Synchronized
  fun synthesize(speakerId: Int, text: String, cancelled: () -> Boolean): PersonalVoiceAudio {
    require(speakerId in 0..9) { "INVALID_SUPERTONIC_SPEAKER" }
    require(text.isNotBlank() && text.length <= 4000) { "TEXT_LENGTH_LIMIT" }
    if (cancelled()) throw CancellationException()
    val began = System.nanoTime()
    val tts =
      engine
        ?: run {
          models.verify()
          fun path(name: String) = File(models.directory, name).absolutePath
          OfflineTts(
              config =
                OfflineTtsConfig(
                  model =
                    OfflineTtsModelConfig(
                      supertonic =
                        OfflineTtsSupertonicModelConfig(
                          durationPredictor = path("duration_predictor.int8.onnx"),
                          textEncoder = path("text_encoder.int8.onnx"),
                          vectorEstimator = path("vector_estimator.int8.onnx"),
                          vocoder = path("vocoder.int8.onnx"),
                          ttsJson = path("tts.json"),
                          unicodeIndexer = path("unicode_indexer.bin"),
                          voiceStyle = path("voice.bin"),
                        ),
                      numThreads = minOf(4, Runtime.getRuntime().availableProcessors()),
                      debug = false,
                      provider = "cpu",
                    ),
                  maxNumSentences = 1,
                ),
            )
            .also { engine = it }
        }
    if (cancelled()) throw CancellationException()
    val callback = SpeechAudioCallback(began, tts.sampleRate(), cancelled)
    val result = tts.generateWithCallback(text, speakerId, 1.0f, callback)
    if (cancelled()) throw CancellationException()
    check(!callback.tooLong) { "OUTPUT_TOO_LONG" }
    check(result.samples.isNotEmpty()) { "NO_GENERATED_AUDIO" }
    return PersonalVoiceAudio(
      PersonalVoiceWav.encode(result.samples, result.sampleRate),
      (System.nanoTime() - began) / 1_000_000,
      callback.firstAudioMs,
      result.samples.size * 1000L / result.sampleRate,
    )
  }

  @Synchronized
  override fun close() {
    engine?.release()
    engine = null
  }
}
