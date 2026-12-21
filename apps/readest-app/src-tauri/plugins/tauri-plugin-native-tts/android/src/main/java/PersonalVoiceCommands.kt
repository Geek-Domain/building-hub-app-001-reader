package com.readest.native_tts

import android.app.Activity
import android.os.Build
import android.util.Base64
import app.tauri.annotation.InvokeArg
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import org.json.JSONArray
import java.net.URL
import java.net.HttpURLConnection
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.CancellationException
import java.util.concurrent.atomic.AtomicBoolean

@InvokeArg
class PersonalVoiceArgs {
  var action:String="status"
  var id:String=""
  var name:String=""
  var reference:String=""
  var fingerprint:String=""
  var text:String=""
  var requestId:String=""
}

// Files are under Android's noBackupFilesDir, not shared storage or settings sync.
class PersonalVoiceCommands(private val activity:Activity) {
  private val root=java.io.File(activity.noBackupFilesDir,"building-hub-voice")
  private val profiles=PersonalVoiceFiles(root)
  private val models=PocketModelFiles(root)
  private val synthesis=PocketSynthesis(models)
  private val kokoroModels=KokoroModelFiles(root)
  private val kokoroSynthesis=KokoroSynthesis(kokoroModels)
  private val supertonicModels=SupertonicModelFiles(root)
  private val supertonicSynthesis=SupertonicSynthesis(supertonicModels)
  private val worker=Executors.newSingleThreadExecutor()
  private val jobs=ConcurrentHashMap<String,AtomicBoolean>()
  private val cancelledRequests=ConcurrentHashMap.newKeySet<String>()
  private val verifiedRefCache=ConcurrentHashMap<String,ByteArray>()
  @Volatile private var installActive=false
  @Volatile private var installTarget=""
  @Volatile private var installPhase=""
  @Volatile private var installBytes=0L
  @Volatile private var installTotal=0L
  private val supported get()=Build.VERSION.SDK_INT>=26 && Build.SUPPORTED_ABIS.contains("arm64-v8a")
  fun close() {
    jobs.values.forEach{it.set(true)}
    verifiedRefCache.clear()
    worker.execute{synthesis.close();kokoroSynthesis.close();supertonicSynthesis.close()}
    worker.shutdown()
  }
  private fun updateInstallProgress(target:String,phase:String,bytes:Long,total:Long) {
    installActive=true;installTarget=target;installPhase=phase;installBytes=bytes;installTotal=total
  }
  private fun clearInstallProgress() {
    installActive=false;installTarget="";installPhase="";installBytes=0L;installTotal=0L
  }
  private fun openHttpsDownload(rawUrl:String):HttpURLConnection {
    var url=URL(rawUrl)
    var connection:HttpURLConnection?=null
    // Redirects remain HTTPS. Archive and extracted files must match the pin.
    repeat(6){
      if(connection==null) {
        val next=(url.openConnection() as HttpURLConnection).apply{
          connectTimeout=30000;readTimeout=60000;instanceFollowRedirects=false
        }
        if(next.responseCode in 300..399){
          val location=next.getHeaderField("Location")?:error("MODEL_DOWNLOAD_FAILED")
          val redirected=URL(url,location);check(redirected.protocol=="https"){"HTTPS_REQUIRED"}
          next.disconnect();url=redirected
        }else connection=next
      }
    }
    return connection?:error("MODEL_REDIRECT_LIMIT")
  }
  fun execute(invoke:Invoke) {
    val args=invoke.parseArgs(PersonalVoiceArgs::class.java)
    if(args.action=="cancel") {
      if(args.requestId.length<=80) {
        cancelledRequests.add(args.requestId);jobs[args.requestId]?.set(true)
        if(cancelledRequests.size>256)cancelledRequests.firstOrNull()?.let{cancelledRequests.remove(it)}
      }
      invoke.resolve();return
    }
    if(args.action=="status") {
      invoke.resolve(JSObject().apply{
        put("supported",supported);put("installed",supported && models.installed())
        put("modelBytes",PocketModelPin.BYTES);put("modelId","pocket-en-int8-20260126")
        put("profiles",JSONArray(profiles.list().map{voice->JSObject().apply{
          put("id",voice.id);put("name",voice.name);put("lang",voice.lang)
          put("fingerprint",voice.fingerprint);put("ready",voice.ready)
        }}))
      });return
    }
    if(args.action=="kokoro_status") {
      invoke.resolve(JSObject().apply{
        put("supported",supported);put("installed",supported && kokoroModels.installed())
        put("modelBytes",KokoroModelPin.BYTES);put("modelId",KokoroModelPin.DIR_NAME)
      });return
    }
    if(args.action=="supertonic_status") {
      invoke.resolve(JSObject().apply{
        put("supported",supported);put("installed",supported && supertonicModels.installed())
        put("modelBytes",SupertonicModelPin.BYTES);put("modelId",SupertonicModelPin.DIR_NAME)
      });return
    }
    if(args.action=="install_progress") {
      invoke.resolve(JSObject().apply{
        put("active",installActive);put("target",installTarget)
        put("phase",installPhase);put("bytes",installBytes);put("totalBytes",installTotal)
      });return
    }
    if(!supported){invoke.reject("PERSONAL_VOICE_UNSUPPORTED_DEVICE");return}
    val id=args.requestId.ifEmpty{UUID.randomUUID().toString()}
    require(id.length<=80){"INVALID_REQUEST_ID"}
    val cancel=AtomicBoolean(cancelledRequests.remove(id))
    if(jobs.putIfAbsent(id,cancel)!=null){invoke.reject("VOICE_REQUEST_EXISTS");return}
    worker.execute {
      try {
        if(cancel.get())throw CancellationException()
        when(args.action) {
          "install"->{
            try {
              if(runCatching{models.verify()}.isFailure) {
                synthesis.close();kokoroSynthesis.close();supertonicSynthesis.close()
                updateInstallProgress("pocket","downloading",0L,PocketModelPin.BYTES)
                val download=openHttpsDownload(PocketModelPin.URL)
                try {check(download.responseCode==200){"MODEL_DOWNLOAD_FAILED"}
                  download.inputStream.use{
                    models.install(it,{cancel.get()}){phase,bytes,total->
                      updateInstallProgress("pocket",phase,bytes,total)
                    }
                  }
                }finally{download.disconnect()}
              }
              models.verify();invoke.resolve()
            } finally { clearInstallProgress() }
          }
          "kokoro_install"->{
            try {
              if(runCatching{kokoroModels.verify()}.isFailure) {
                synthesis.close();kokoroSynthesis.close();supertonicSynthesis.close()
                updateInstallProgress("kokoro","downloading",0L,KokoroModelPin.BYTES)
                val download=openHttpsDownload(KokoroModelPin.URL)
                try {check(download.responseCode==200){"MODEL_DOWNLOAD_FAILED"}
                  download.inputStream.use{
                    kokoroModels.install(it,{cancel.get()}){phase,bytes,total->
                      updateInstallProgress("kokoro",phase,bytes,total)
                    }
                  }
                }finally{download.disconnect()}
              }
              kokoroModels.verify();invoke.resolve()
            } finally { clearInstallProgress() }
          }
          "supertonic_install"->{
            try {
              if(runCatching{supertonicModels.verify()}.isFailure) {
                synthesis.close();kokoroSynthesis.close();supertonicSynthesis.close()
                updateInstallProgress("supertonic","downloading",0L,SupertonicModelPin.BYTES)
                val download=openHttpsDownload(SupertonicModelPin.URL)
                try {check(download.responseCode==200){"MODEL_DOWNLOAD_FAILED"}
                  download.inputStream.use{
                    supertonicModels.install(it,{cancel.get()}){phase,bytes,total->
                      updateInstallProgress("supertonic",phase,bytes,total)
                    }
                  }
                }finally{download.disconnect()}
              }
              supertonicModels.verify();invoke.resolve()
            } finally { clearInstallProgress() }
          }
          "save"->{
            require(args.reference.length<=960064){"INVALID_REFERENCE"}
            profiles.save(args.id,args.name,Base64.decode(args.reference,Base64.DEFAULT));invoke.resolve()
          }
          "delete"->{
            synthesis.close()
            verifiedRefCache.keys.removeIf{it.startsWith("${args.id}:")}
            profiles.delete(args.id);invoke.resolve()
          }
          "synthesize"->{
            // Keep only one native model resident when switching voice engines.
            kokoroSynthesis.close()
            supertonicSynthesis.close()
            val profile=profiles.list().find{it.id==args.id && it.fingerprint==args.fingerprint}
              ?:error("PROFILE_NOT_FOUND")
            val cacheKey="${profile.id}:${profile.fingerprint}"
            val reference=verifiedRefCache[cacheKey]?:run{
              val loaded=profiles.reference(profile.id).readBytes()
              check(voiceSha(loaded)==profile.fingerprint){"PROFILE_HASH_MISMATCH"}
              if(verifiedRefCache.size>=4)verifiedRefCache.clear()
              verifiedRefCache[cacheKey]=loaded
              loaded
            }
            val result=synthesis.synthesize(reference,args.text,profile.fingerprint){cancel.get()}
            if(!profile.ready)profiles.markReady(profile.id)
            invoke.resolve(JSObject().apply{
              put("audio",Base64.encodeToString(result.wav,Base64.NO_WRAP))
              put("elapsedMs",result.elapsedMs);put("firstAudioMs",result.firstAudioMs);put("durationMs",result.durationMs)
            })
          }
          "kokoro_synthesize"->{
            synthesis.close()
            supertonicSynthesis.close()
            verifiedRefCache.clear()
            val sid=args.id.toIntOrNull()?:error("INVALID_KOKORO_SPEAKER")
            val result=kokoroSynthesis.synthesize(sid,args.text){cancel.get()}
            invoke.resolve(JSObject().apply{
              put("audio",Base64.encodeToString(result.wav,Base64.NO_WRAP))
              put("elapsedMs",result.elapsedMs);put("firstAudioMs",result.firstAudioMs);put("durationMs",result.durationMs)
            })
          }
          "supertonic_synthesize"->{
            synthesis.close()
            kokoroSynthesis.close()
            verifiedRefCache.clear()
            val sid=args.id.toIntOrNull()?:error("INVALID_SUPERTONIC_SPEAKER")
            val result=supertonicSynthesis.synthesize(sid,args.text){cancel.get()}
            invoke.resolve(JSObject().apply{
              put("audio",Base64.encodeToString(result.wav,Base64.NO_WRAP))
              put("elapsedMs",result.elapsedMs);put("firstAudioMs",result.firstAudioMs);put("durationMs",result.durationMs)
            })
          }
          "release"->{verifiedRefCache.clear();synthesis.close();invoke.resolve()}
          "kokoro_release"->{kokoroSynthesis.close();invoke.resolve()}
          "supertonic_release"->{supertonicSynthesis.close();invoke.resolve()}
          else->invoke.reject("UNKNOWN_VOICE_ACTION")
        }
      }catch(_:CancellationException){invoke.reject("VOICE_CANCELLED")}
      catch(_:LinkageError){invoke.reject("VOICE_RUNTIME_UNAVAILABLE")}
      catch(_:OutOfMemoryError){synthesis.close();kokoroSynthesis.close();supertonicSynthesis.close();invoke.reject("VOICE_MEMORY_LIMIT")}
      catch(error:Exception){
        android.util.Log.e("PersonalVoice", "action=${args.action} failed", error)
        val detail = error.message?.replace(Regex("[\\r\\n]+"), " ")?.trim()?.take(120)
        invoke.reject(if (!detail.isNullOrEmpty()) detail else "PERSONAL_VOICE_FAILED")
      }
      finally{jobs.remove(id,cancel);cancelledRequests.remove(id)}
    }
  }
}
