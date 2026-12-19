package com.readest.native_tts

// Pinned official Kokoro-82M INT8 archive and metadata, verified 19 December 2026.
object KokoroModelPin {
  const val URL =
    "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-int8-en-v0_19.tar.bz2"
  const val SHA256 = "c9f0dd393615805b0bab050c340834d5e684e732aec91c0e860cd30e982c08bd"
  const val BYTES = 103248205L
  const val DIR_NAME = "kokoro-int8-en-v0_19"
  const val PREFIX = "kokoro-int8-en-v0_19/"
  val REQUIRED_FILES = listOf("model.int8.onnx", "voices.bin", "tokens.txt")
}
