package com.readest.native_tts

import java.io.File
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest
import java.util.Properties
import java.util.UUID
import java.util.concurrent.CancellationException
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream

data class PersonalVoicePcm(val samples: FloatArray, val sampleRate: Int)
data class PersonalVoiceProfile(val id: String, val name: String, val fingerprint: String, val ready: Boolean, val lang: String = "en")

object PersonalVoiceWav {
  fun decodeReference(bytes: ByteArray): PersonalVoicePcm {
    require(bytes.size in 44..720044) { "INVALID_REFERENCE" }
    val b=ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
    fun text(at:Int,count:Int)=String(bytes,at,count,Charsets.US_ASCII)
    require(text(0,4)=="RIFF" && text(8,8)=="WAVEfmt " && text(36,4)=="data") { "INVALID_REFERENCE" }
    require(b.getInt(16)==16 && b.getShort(20).toInt()==1 && b.getShort(22).toInt()==1 &&
      b.getInt(24)==24000 && b.getShort(34).toInt()==16 && b.getInt(40)==bytes.size-44 &&
      (bytes.size-44)%2==0 && b.getInt(4)==bytes.size-8) { "INVALID_REFERENCE" }
    val count=(bytes.size-44)/2
    require(count in 120000..360000) { "REFERENCE_DURATION_5_15" }
    val samples=FloatArray(count){b.getShort(44+it*2)/32768f}
    require(samples.any{kotlin.math.abs(it)>0.001f}) { "SILENT_REFERENCE" }
    return PersonalVoicePcm(samples,24000)
  }
  fun encode(samples:FloatArray,rate:Int):ByteArray {
    require(rate in 8000..48000 && samples.isNotEmpty() && samples.size <= rate*120) { "INVALID_AUDIO" }
    val b=ByteBuffer.allocate(44+samples.size*2).order(ByteOrder.LITTLE_ENDIAN)
    b.put("RIFF".toByteArray());b.putInt(36+samples.size*2);b.put("WAVEfmt ".toByteArray());b.putInt(16)
    b.putShort(1);b.putShort(1);b.putInt(rate);b.putInt(rate*2);b.putShort(2);b.putShort(16)
    b.put("data".toByteArray());b.putInt(samples.size*2)
    samples.forEach{require(it.isFinite()){ "INVALID_AUDIO" };b.putShort((it.coerceIn(-1f,1f)*32767).toInt().toShort())}
    return b.array()
  }
}

internal fun voiceSha(bytes: ByteArray)=MessageDigest.getInstance("SHA-256").digest(bytes).joinToString(""){"%02x".format(it)}
internal fun fileSha(file:File):String {
  val digest=MessageDigest.getInstance("SHA-256")
  file.inputStream().use{input->val buffer=ByteArray(65536);while(true){val count=input.read(buffer);if(count<0)break;digest.update(buffer,0,count)}}
  return digest.digest().joinToString(""){"%02x".format(it)}
}

class PersonalVoiceFiles(private val root: File) {
  private val voices=File(root,"personal-voices").also{check(it.mkdirs()||it.isDirectory)}
  private fun directory(id:String):File {
    require(Regex("[A-Za-z0-9_-]{1,80}").matches(id)){ "INVALID_PROFILE_ID" }
    return File(voices,id)
  }
  @Synchronized fun save(id:String,name:String,bytes:ByteArray) {
    require(name.trim().isNotEmpty() && name.length<=80){ "INVALID_PROFILE_NAME" }
    PersonalVoiceWav.decodeReference(bytes)
    val target=directory(id)
    // Immutable identity: replacing a reference needs a new id/cache namespace.
    if(target.exists()) {
      require(reference(id).readBytes().contentEquals(bytes)){ "PROFILE_ALREADY_EXISTS" }
      return
    }
    val staging=File(voices,".pending-${UUID.randomUUID()}").also{check(it.mkdir())}
    try {
      File(staging,"reference.wav").writeBytes(bytes)
      val props=Properties().apply{setProperty("name",name.trim());setProperty("sha256",voiceSha(bytes));setProperty("ready","false")}
      File(staging,"profile.properties").outputStream().use{props.store(it,null)}
      check(staging.renameTo(target)){ "PROFILE_SAVE_FAILED" }
    } finally{staging.deleteRecursively()}
  }
  @Synchronized fun list():List<PersonalVoiceProfile> = voices.listFiles().orEmpty()
    .filter{it.isDirectory && !it.name.startsWith(".")}.mapNotNull{dir->
      runCatching{
        val p=Properties().apply{File(dir,"profile.properties").inputStream().use{load(it)}}
        PersonalVoiceProfile(dir.name,p.getProperty("name"),p.getProperty("sha256"),p.getProperty("ready")=="true")
      }.getOrNull()
    }.sortedBy{it.name}
  @Synchronized fun reference(id:String):File {
    val ref=File(directory(id),"reference.wav")
    require(ref.isFile && ref.length()<=720044){ "PROFILE_NOT_FOUND" };return ref
  }
  @Synchronized fun markReady(id:String) {
    val file=File(directory(id),"profile.properties")
    val p=Properties().apply{file.inputStream().use{load(it)}}
    p.setProperty("ready","true");file.outputStream().use{p.store(it,null)}
  }
  @Synchronized fun delete(id:String){val dir=directory(id);check(!dir.exists()||dir.deleteRecursively()){ "PROFILE_DELETE_FAILED" }}
}

class PocketModelFiles(private val root: File) {
  val directory=File(root,"pocket-en-int8-20260126")
  fun installed():Boolean = File(directory,"verified").readTextOrNull()==PocketModelPin.SHA256 &&
    PocketModelPin.FILES.all{(name,pin)->File(directory,name).let{it.isFile && it.length()==pin.first}}
  fun verify() {
    check(installed()){ "MODEL_NOT_INSTALLED" }
    check(PocketModelPin.FILES.all{(name,pin)->fileSha(File(directory,name))==pin.second}){ "MODEL_HASH_MISMATCH" }
  }
  fun install(
    input:InputStream,
    cancelled:()->Boolean,
    onProgress:(phase:String,bytes:Long,total:Long)->Unit={_,_,_->}
  ) {
    check(root.mkdirs()||root.isDirectory)
    val archive=File(root,".model-${UUID.randomUUID()}.tar.bz2")
    val staging=File(root,".model-${UUID.randomUUID()}")
    try {
      var total=0L
      onProgress("downloading",0L,PocketModelPin.BYTES)
      archive.outputStream().use{out->input.use{source->
        val buffer=ByteArray(65536)
        while(true){if(cancelled())throw CancellationException();val count=source.read(buffer);if(count<0)break
          total+=count;require(total<=PocketModelPin.BYTES){ "MODEL_ARCHIVE_SIZE" };out.write(buffer,0,count)
          onProgress("downloading",total,PocketModelPin.BYTES)}
      }}
      onProgress("extracting",PocketModelPin.BYTES,PocketModelPin.BYTES)
      require(total==PocketModelPin.BYTES && fileSha(archive)==PocketModelPin.SHA256){ "MODEL_ARCHIVE_HASH" }
      check(staging.mkdir())
      val found=mutableSetOf<String>()
      TarArchiveInputStream(BZip2CompressorInputStream(archive.inputStream())).use{tar->
        while(true){
          if(cancelled())throw CancellationException()
          val entry=tar.nextEntry?:break
          val prefix="sherpa-onnx-pocket-tts-int8-2026-01-26/"
          if(!entry.name.startsWith(prefix))continue
          val name=entry.name.removePrefix(prefix)
          val pin=PocketModelPin.FILES[name]?:continue
          require(entry.isFile && entry.size==pin.first && found.add(name)){ "INVALID_MODEL_ENTRY" }
          val target=File(staging,name)
          target.outputStream().use{out->
            val buffer=ByteArray(65536);var size=0L
            while(true){if(cancelled())throw CancellationException();val count=tar.read(buffer);if(count<0)break
              size+=count;require(size<=pin.first);out.write(buffer,0,count)}
            require(size==pin.first)
          }
          require(fileSha(target)==pin.second){ "MODEL_FILE_HASH" }
        }
      }
      require(found==PocketModelPin.FILES.keys){ "MODEL_FILES_MISSING" }
      onProgress("verifying",PocketModelPin.BYTES,PocketModelPin.BYTES)
      File(staging,"verified").writeText(PocketModelPin.SHA256)
      // Never overwrite a working installation during a failed/cancelled import.
      if(cancelled())throw CancellationException()
      if(directory.exists() && runCatching{verify()}.isSuccess)return
      val previous=File(root,".previous-${UUID.randomUUID()}")
      if(directory.exists())check(directory.renameTo(previous)){ "MODEL_REPAIR_FAILED" }
      if(!staging.renameTo(directory)) {
        if(previous.exists())previous.renameTo(directory)
        error("MODEL_INSTALL_FAILED")
      }
      previous.deleteRecursively()
    } finally {archive.delete();staging.deleteRecursively()}
  }
}
private fun File.readTextOrNull():String?=runCatching{readText()}.getOrNull()
