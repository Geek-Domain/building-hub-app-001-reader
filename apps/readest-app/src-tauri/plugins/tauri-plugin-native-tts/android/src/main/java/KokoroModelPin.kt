package com.readest.native_tts

// Pinned official Kokoro-82M v1.0 multi-lang INT8 archive and metadata, verified 20 December 2026
// against bundled sherpa-onnx 2.0.1 runtime.
object KokoroModelPin {
  const val URL =
    "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-int8-multi-lang-v1_0.tar.bz2"
  const val SHA256 = "72c347230107ef8a31098ec4d468a605244beef5f1ed00db97efa13518800653"
  const val BYTES = 132353410L
  const val DIR_NAME = "kokoro-int8-multi-lang-v1_0"
  const val PREFIX = "kokoro-int8-multi-lang-v1_0/"
  val REQUIRED_FILES =
    listOf("model.int8.onnx", "voices.bin", "tokens.txt", "lexicon-us-en.txt", "lexicon-gb-en.txt")
}
