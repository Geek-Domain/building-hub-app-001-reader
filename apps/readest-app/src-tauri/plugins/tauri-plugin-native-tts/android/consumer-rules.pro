# JNI accesses these configuration classes and fields by name.
-keep class com.k2fsa.sherpa.onnx.** { *; }

# Sherpa resolves the concrete callback by name and exact JVM descriptor.
-keep class com.readest.native_tts.SpeechAudioCallback { *; }
