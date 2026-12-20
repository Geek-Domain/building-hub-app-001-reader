package com.readest.native_tts

// Pinned official archive and extracted file hashes, verified 20 December 2026.
object PocketModelPin {
  const val URL = "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/sherpa-onnx-pocket-tts-int8-2026-01-26.tar.bz2"
  const val SHA256 = "f4da7c7bd465f7b91e89191487fe90504396a51d6f0bcf94d0787633e2657293"
  const val BYTES = 98337865L
  val FILES = mapOf(
    "lm_main.int8.onnx" to Pair(76341079L, "bfc0c7e7e3d72864fa3bb2ee499f62f21ddc1474b885f5f3ca570f8be73e787e"),
    "vocab.json" to Pair(69478L, "6fb646346cf931016f70c4921aab0900ce7a304b893cb02135c74e294abfea01"),
    "decoder.int8.onnx" to Pair(22693618L, "12b0857402d31aead94df19d6783b4350d1f740e811f3a3202c70ad89ae11eea"),
    "lm_flow.int8.onnx" to Pair(9962530L, "8d627d235c44a597da908e1085ebe241cbbe358964c502c5a5063d18851a5529"),
    "encoder.onnx" to Pair(72713165L, "e8f2f6d301ffb96e398b138a7dc6d3038622d236044636b73d920bab85890260"),
    "README.md" to Pair(499L, "57398d41e9091ba710054999362805361a5826090711f43c2fe0861abe534678"),
    "text_conditioner.onnx" to Pair(16388343L, "0b84e837d7bfaf2c896627b03e3f080320309f37f4fc7df7698c644f7ba5e6b1"),
    "token_scores.json" to Pair(123616L, "5be2f278caf9b9800741f0fd82bff677f4943ec764c356f907213434b622d958"),
    "LICENSE" to Pair(18655L, "fe7b4ce83b8381cc5b216bbb4af73c570688d1b819c73bbaed8ca401f4677cd6")
  )
}
