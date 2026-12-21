package com.readest.native_tts

// Pinned official Supertonic INT8 archive and metadata, verified 21 December 2026
// against bundled sherpa-onnx 2.0.1 runtime.
object SupertonicModelPin {
  const val URL =
    "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/sherpa-onnx-supertonic-tts-int8-2026-03-06.tar.bz2"
  const val SHA256 = "8c74359f63edd5045d47747f65331f0f6dbcbc91d7e898dd756d631295fe3259"
  const val BYTES = 84692981L
  const val DIR_NAME = "sherpa-onnx-supertonic-tts-int8-2026-03-06"
  const val PREFIX = "sherpa-onnx-supertonic-tts-int8-2026-03-06/"
  val REQUIRED_FILES =
    listOf(
      "duration_predictor.int8.onnx",
      "text_encoder.int8.onnx",
      "vector_estimator.int8.onnx",
      "vocoder.int8.onnx",
      "tts.json",
      "unicode_indexer.bin",
      "voice.bin",
    )
}
