# APP-001 native personal voice adapter decision

9 November 2026. Continue the existing Readest/React/Tauri/Kotlin architecture.
The user has authorised implementation. This is a native adapter, not a rewrite.

Use Sherpa ONNX 2.0.1, source af2d8d81dbfa61c4cea4c568da78f3982edca005,
through its published Android AAR and Kotlin OfflineTts Pocket API. It has a
reference-audio GenerationConfig and cancellable PCM callback, fitting the
existing buffered speech provider. Runtime code: Apache 2.0; ONNX Runtime: MIT;
Pocket model weights: CC BY 4.0 and their stated consent/use conditions.

Compared with embedding PocketTTS.cpp plus a bespoke JNI bridge, this reuses a
published Kotlin API and reduces native build dependencies. A separate Android
system TTS app would require leaving our Voice Studio to import/manage profiles.
Browser-only inference is not selected without measured Android WebView support.
These are engineering reasons, not claims of lower runtime RAM or faster audio.

Install the pinned 98,336,520-byte official int8 Pocket archive only on a user tap.
Verify published archive SHA256 and per-file hashes before inference. Store models,
references and generated transient PCM in Android noBackupFilesDir. Keep originals
private, with no silent uploads or hosted fallback. Model download/install is bounded and cancellable; repair uses fully verified
staging, directory renames and rollback on replacement failure. Inference is serialised and stops on cancellation.

Connect real prepared references to TTSClient/SpeechProvider, existing voice picker,
preview and book anchors. Do not mark a recording usable before the native model
probe succeeds. Actual user voice identity and expression, phone RAM/latency/battery,
background audio, and microphone capture remain device acceptance gates.

Model licensing wording resolved through primary records: KevinAHM's model card at
355aac517813b2915a662801f8a3a31a2304aa4d states models CC BY 4.0 and code Apache 2.0.
Sherpa maintainer csukuangfj confirms the earlier NC wording predates the corrected
licence in https://github.com/k2-fsa/sherpa-onnx/issues/4098 (25 October 2026).
The archive's bundled LICENSE is CC BY 4.0. Preserve the original archive README as
historical provenance and supply current attribution, rather than changing weights
or misdescribing their terms. No proprietary voice assets are bundled.
