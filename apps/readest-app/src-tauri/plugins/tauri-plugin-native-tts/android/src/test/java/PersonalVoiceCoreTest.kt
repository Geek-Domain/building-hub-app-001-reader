package com.readest.native_tts

import org.junit.Test
import org.junit.Assert.*
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.file.Files

class PersonalVoiceCoreTest {
  @Test fun sherpaCallbackHasExactJniSignatureAndStopsAtLimitOrCancellation() {
    var cancelled = false
    val callback = SpeechAudioCallback(System.nanoTime(), 1) { cancelled }
    val method = callback.javaClass.getMethod("invoke", FloatArray::class.java)
    assertEquals(Int::class.javaObjectType, method.returnType)
    assertEquals(1, method.invoke(callback, FloatArray(120)))
    assertEquals(0, method.invoke(callback, FloatArray(1)))
    assertTrue(callback.tooLong)
    cancelled = true
    val stopped = SpeechAudioCallback(System.nanoTime(), 24000) { cancelled }
    assertEquals(0, method.invoke(stopped, FloatArray(1)))
    assertFalse(stopped.tooLong)
  }

  private fun wav(seconds: Int = 10): ByteArray {
    val rate=24000;val count=rate*seconds
    return ByteBuffer.allocate(44+count*2).order(ByteOrder.LITTLE_ENDIAN).apply {
      put("RIFF".toByteArray());putInt(36+count*2);put("WAVEfmt ".toByteArray());putInt(16)
      putShort(1);putShort(1);putInt(rate);putInt(rate*2);putShort(2);putShort(16)
      put("data".toByteArray());putInt(count*2)
      repeat(count){putShort((kotlin.math.sin(it*0.1)*6000).toInt().toShort())}
    }.array()
  }
  @Test fun validatesAndDecodesPreparedReferenceWithoutAlteringSamples() {
    val decoded=PersonalVoiceWav.decodeReference(wav())
    assertEquals(24000,decoded.sampleRate)
    assertEquals(240000,decoded.samples.size)
    assertTrue(decoded.samples.any{it>0.1f})
  }
  @Test fun rejectsTruncationWrongFormatSilenceAndWrongDuration() {
    for(bytes in listOf(wav().copyOf(80),wav(4),wav(16),ByteArray(480044))) {
      assertThrows(IllegalArgumentException::class.java){PersonalVoiceWav.decodeReference(bytes)}
    }
    val wrong=wav();wrong[22]=2
    assertThrows(IllegalArgumentException::class.java){PersonalVoiceWav.decodeReference(wrong)}
  }
  @Test fun savesListsAndDeletesOnlyTheSelectedLocalProfile() {
    val root=Files.createTempDirectory("voice-test").toFile()
    try {
      val store=PersonalVoiceFiles(root)
      store.save("voice-one","Own voice",wav())
      store.save("voice-two","Another voice",wav())
      assertEquals(listOf("voice-one","voice-two"),store.list().map{it.id}.sorted())
      assertEquals(wav().toList(),store.reference("voice-one").readBytes().toList())
      store.delete("voice-one")
      assertEquals(listOf("voice-two"),store.list().map{it.id})
      assertThrows(IllegalArgumentException::class.java){store.save("../escape","Bad",wav())}
      assertThrows(IllegalArgumentException::class.java){store.reference("../../escape")}
    } finally {root.deleteRecursively()}
  }
  @Test fun rejectsMissingOrCorruptedModelWithoutClaimingReady() {
    val root=Files.createTempDirectory("model-test").toFile()
    try {
      val store=PocketModelFiles(root)
      assertFalse(store.installed())
      assertThrows(IllegalStateException::class.java){store.verify()}
      assertThrows(IllegalArgumentException::class.java){store.install(wav().inputStream(),cancelled={false})}
      assertFalse(store.installed())
    } finally{root.deleteRecursively()}
  }

  @Test fun repairsCorruptedModelOnlyAfterReplacementIsFullyVerified() {
    val archive=System.getenv("APP001_POCKET_ARCHIVE")
    org.junit.Assume.assumeTrue(archive!=null)
    val root=Files.createTempDirectory("model-repair-test").toFile()
    try {
      val models=PocketModelFiles(root)
      java.io.File(archive!!).inputStream().use{models.install(it,cancelled={false})}
      java.io.File(models.directory,"vocab.json").writeText("broken")
      assertFalse(models.installed())
      assertThrows(IllegalArgumentException::class.java){models.install(wav().inputStream(),cancelled={false})}
      assertEquals("broken",java.io.File(models.directory,"vocab.json").readText())
      java.io.File(archive).inputStream().use{models.install(it,cancelled={false})}
      assertTrue(models.installed());models.verify()
    } finally {root.deleteRecursively()}
  }
  @Test fun pinnedArchiveInstallsAndRunsActualNativeInferenceWithSyntheticReference() {
    val archive=System.getenv("APP001_POCKET_ARCHIVE")
    org.junit.Assume.assumeTrue(archive!=null)
    val root=Files.createTempDirectory("native-pocket-test").toFile()
    try {
      val models=PocketModelFiles(root)
      java.io.File(archive!!).inputStream().use{models.install(it,cancelled={false})}
      assertTrue(models.installed());models.verify()
      val engine=PocketSynthesis(models)
      try {
        val result=engine.synthesize(wav(),"A short offline narration test."){false}
        assertTrue(result.wav.size>44)
        assertTrue(result.durationMs>0)
        assertTrue(result.wav.drop(44).any{it.toInt()!=0})
        println("SYNTHETIC_REFERENCE_SMOKE elapsedMs=${result.elapsedMs} firstAudioMs=${result.firstAudioMs} durationMs=${result.durationMs}")
        assertThrows(java.util.concurrent.CancellationException::class.java){engine.synthesize(wav(),"Cancelled."){true}}
      } finally {engine.close()}
    } finally {root.deleteRecursively()}
  }
}
