package com.readest.native_tts

// Pinned official archive and extracted file hashes, verified 9 November 2026.
object PocketModelPin {
  const val URL = "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/sherpa-onnx-pocket-tts-int8-2026-01-26.tar.bz2"
  const val SHA256 = "2f3b88823cbbb9bf0b2477ec8ae7b3fec417b3a87b6bb5f256dba66f2ad967cb"
  const val BYTES = 98336520L
  val FILES = mapOf(
    "lm_main.int8.onnx" to Pair(76341079L, "bfc0c7e7e3d72864fa3bb2ee499f62f21ddc1474b885f5f3ca570f8be73e787e"),
    "vocab.json" to Pair(69478L, "6fb646346cf931016f70c4921aab0900ce7a304b893cb02135c74e294abfea01"),
    "decoder.int8.onnx" to Pair(22693618L, "12b0857402d31aead94df19d6783b4350d1f740e811f3a3202c70ad89ae11eea"),
    "lm_flow.int8.onnx" to Pair(9962530L, "8d627d235c44a597da908e1085ebe241cbbe358964c502c5a5063d18851a5529"),
    "encoder.onnx" to Pair(72713165L, "e8f2f6d301ffb96e398b138a7dc6d3038622d236044636b73d920bab85890260"),
    "README.md" to Pair(389L, "2d05e627fe4fa3c625e822efcd20ad2ca62eb3b4fc1d67ae2625cb106b4f689c"),
    "text_conditioner.onnx" to Pair(16388343L, "0b84e837d7bfaf2c896627b03e3f080320309f37f4fc7df7698c644f7ba5e6b1"),
    "token_scores.json" to Pair(123616L, "5be2f278caf9b9800741f0fd82bff677f4943ec764c356f907213434b622d958"),
    "LICENSE" to Pair(18655L, "fe7b4ce83b8381cc5b216bbb4af73c570688d1b819c73bbaed8ca401f4677cd6")
  )
}
