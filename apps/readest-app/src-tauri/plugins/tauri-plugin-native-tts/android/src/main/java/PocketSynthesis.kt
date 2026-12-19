package com.readest.native_tts

import com.k2fsa.sherpa.onnx.GenerationConfig
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsPocketModelConfig
import java.util.concurrent.CancellationException

data class PersonalVoiceAudio(val wav:ByteArray, val elapsedMs:Long, val firstAudioMs:Long, val durationMs:Long)

// One engine is used serially. Never call JNI on the Android UI thread.
class PocketSynthesis(private val models:PocketModelFiles):AutoCloseable {
  private var engine:OfflineTts?=null
  private val decodedCache=LinkedHashMap<String,PersonalVoicePcm>(4,0.75f,true)

  @Synchronized fun synthesize(reference:ByteArray,text:String,cancelled:()->Boolean):PersonalVoiceAudio =
    synthesize(reference,text,null,cancelled)

  @Synchronized fun synthesize(reference:ByteArray,text:String,fingerprint:String?,cancelled:()->Boolean):PersonalVoiceAudio {
    require(text.isNotBlank() && text.length<=4000){ "TEXT_LENGTH_LIMIT" }
    if(cancelled())throw CancellationException()
    val pcm=if(fingerprint!=null){
      decodedCache[fingerprint]?:PersonalVoiceWav.decodeReference(reference).also{decoded->
        if(decodedCache.size>=4){decodedCache.entries.firstOrNull()?.let{decodedCache.remove(it.key)}}
        decodedCache[fingerprint]=decoded
      }
    }else{
      PersonalVoiceWav.decodeReference(reference)
    }
    val began=System.nanoTime()
    val tts=engine?:run{
      models.verify()
      fun path(name:String)=java.io.File(models.directory,name).absolutePath
      OfflineTts(config=OfflineTtsConfig(model=OfflineTtsModelConfig(
        pocket=OfflineTtsPocketModelConfig(lmFlow=path("lm_flow.int8.onnx"),lmMain=path("lm_main.int8.onnx"),
          encoder=path("encoder.onnx"),decoder=path("decoder.int8.onnx"),textConditioner=path("text_conditioner.onnx"),
          vocabJson=path("vocab.json"),tokenScoresJson=path("token_scores.json"),voiceEmbeddingCacheCapacity=8),
        numThreads=minOf(4,Runtime.getRuntime().availableProcessors()),debug=false,provider="cpu"),maxNumSentences=1)).also{engine=it}
    }
    if(cancelled())throw CancellationException()
    var first=0L;var count=0L;var tooLong=false
    val result=tts.generateWithConfigAndCallback(text,GenerationConfig(referenceAudio=pcm.samples,
      referenceSampleRate=pcm.sampleRate,numSteps=5,extra=mapOf("temperature" to "0.7","chunk_size" to "15"))){samples->
      if(first==0L && samples.isNotEmpty())first=(System.nanoTime()-began)/1_000_000
      count+=samples.size
      if(count>tts.sampleRate()*120L)tooLong=true
      if(cancelled()||tooLong)0 else 1
    }
    if(cancelled())throw CancellationException()
    check(!tooLong){ "OUTPUT_TOO_LONG" }
    check(result.samples.isNotEmpty()){ "NO_GENERATED_AUDIO" }
    return PersonalVoiceAudio(PersonalVoiceWav.encode(result.samples,result.sampleRate),
      (System.nanoTime()-began)/1_000_000,first,result.samples.size*1000L/result.sampleRate)
  }
  @Synchronized override fun close(){decodedCache.clear();engine?.release();engine=null}
}
