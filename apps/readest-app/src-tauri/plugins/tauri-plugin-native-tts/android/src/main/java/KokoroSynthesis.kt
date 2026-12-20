package com.readest.native_tts

import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsKokoroModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import java.io.File
import java.io.InputStream
import java.util.UUID
import java.util.concurrent.CancellationException
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream

private const val MAX_KOKORO_EXTRACTED_BYTES = 512L * 1024L * 1024L

class KokoroModelFiles(private val root: File) {
  val directory = File(root, KokoroModelPin.DIR_NAME)

  fun installed(): Boolean {
    val verified = runCatching { File(directory, "verified").readText() }.getOrNull()
    if (verified != KokoroModelPin.SHA256) return false
    return KokoroModelPin.REQUIRED_FILES.all { name ->
      File(directory, name).let { it.isFile && it.length() > 0L }
    }
  }

  fun verify() {
    check(installed()) { "KOKORO_MODEL_NOT_INSTALLED" }
  }

  fun install(
    input: InputStream,
    cancelled: () -> Boolean,
    onProgress: (phase: String, bytes: Long, total: Long) -> Unit = { _, _, _ -> },
  ) {
    check(root.mkdirs() || root.isDirectory)
    val archive = File(root, ".kokoro-${UUID.randomUUID()}.tar.bz2")
    val staging = File(root, ".kokoro-${UUID.randomUUID()}")
    try {
      var total = 0L
      onProgress("downloading", 0L, KokoroModelPin.BYTES)
      archive.outputStream().use { out ->
        input.use { source ->
          val buffer = ByteArray(65536)
          while (true) {
            if (cancelled()) throw CancellationException()
            val count = source.read(buffer)
            if (count < 0) break
            total += count
            require(total <= KokoroModelPin.BYTES) { "MODEL_ARCHIVE_SIZE" }
            out.write(buffer, 0, count)
            onProgress("downloading", total, KokoroModelPin.BYTES)
          }
        }
      }
      onProgress("extracting", KokoroModelPin.BYTES, KokoroModelPin.BYTES)
      require(total == KokoroModelPin.BYTES && fileSha(archive) == KokoroModelPin.SHA256) {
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
          if (!entry.name.startsWith(KokoroModelPin.PREFIX)) continue
          val rel = entry.name.removePrefix(KokoroModelPin.PREFIX).trimEnd('/')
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
              require(extractedBytes <= MAX_KOKORO_EXTRACTED_BYTES) { "MODEL_EXTRACTED_SIZE" }
              out.write(buffer, 0, count)
            }
          }
        }
      }
      val hasFiles =
        KokoroModelPin.REQUIRED_FILES.all { name ->
          File(staging, name).let { it.isFile && it.length() > 0L }
        }
      require(hasFiles) { "MODEL_FILES_MISSING" }
      onProgress("verifying", KokoroModelPin.BYTES, KokoroModelPin.BYTES)
      File(staging, "verified").writeText(KokoroModelPin.SHA256)
      if (cancelled()) throw CancellationException()
      if (directory.exists() && runCatching { verify() }.isSuccess) return
      val previous = File(root, ".kokoro-prev-${UUID.randomUUID()}")
      if (directory.exists()) check(directory.renameTo(previous)) { "MODEL_REPAIR_FAILED" }
      if (!staging.renameTo(directory)) {
        if (previous.exists()) previous.renameTo(directory)
        error("MODEL_INSTALL_FAILED")
      }
      previous.deleteRecursively()
      // Remove superseded v0.19 espeak-only directory so the device does not keep 150 MB of dead weights.
      File(root, "kokoro-int8-en-v0_19").takeIf { it.exists() }?.deleteRecursively()
    } finally {
      archive.delete()
      staging.deleteRecursively()
    }
  }
}

// One engine is used serially. Never call JNI on the Android UI thread.
class KokoroSynthesis(private val models: KokoroModelFiles) : AutoCloseable {
  private var engine: OfflineTts? = null

  @Synchronized
  fun synthesize(speakerId: Int, text: String, cancelled: () -> Boolean): PersonalVoiceAudio {
    require(speakerId in 0..53) { "INVALID_KOKORO_SPEAKER" }
    require(text.isNotBlank() && text.length <= 4000) { "TEXT_LENGTH_LIMIT" }
    if (cancelled()) throw CancellationException()
    val began = System.nanoTime()
    val tts =
      engine
        ?: run {
          models.verify()
          fun path(name: String) = File(models.directory, name).absolutePath
          // sherpa-onnx >= 2.0.0 removed espeak-ng and ignores dataDir; US+UK lexicons handle English offline.
          OfflineTts(
              config =
                OfflineTtsConfig(
                  model =
                    OfflineTtsModelConfig(
                      kokoro =
                        OfflineTtsKokoroModelConfig(
                          model = path("model.int8.onnx"),
                          voices = path("voices.bin"),
                          tokens = path("tokens.txt"),
                          dataDir = "",
                          lexicon = "${path("lexicon-us-en.txt")},${path("lexicon-gb-en.txt")}",
                          lengthScale = 1.0f,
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
    var first = 0L
    var count = 0L
    var tooLong = false
    val result =
      tts.generateWithCallback(text, speakerId, 1.0f) { samples ->
        if (first == 0L && samples.isNotEmpty()) first = (System.nanoTime() - began) / 1_000_000
        count += samples.size
        if (count > tts.sampleRate() * 120L) tooLong = true
        if (cancelled() || tooLong) 0 else 1
      }
    if (cancelled()) throw CancellationException()
    check(!tooLong) { "OUTPUT_TOO_LONG" }
    check(result.samples.isNotEmpty()) { "NO_GENERATED_AUDIO" }
    return PersonalVoiceAudio(
      PersonalVoiceWav.encode(result.samples, result.sampleRate),
      (System.nanoTime() - began) / 1_000_000,
      first,
      result.samples.size * 1000L / result.sampleRate,
    )
  }

  @Synchronized
  override fun close() {
    engine?.release()
    engine = null
  }
}
