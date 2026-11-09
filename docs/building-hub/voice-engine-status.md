# Personal narration implementation status, 9 November 2026

## Implemented source, not accepted on Android

Voice Studio records through MediaRecorder where the host grants microphone access.
An audio capture/import input also lets Android offer its recorder or a saved file.
It accepts decoded 30–300-second sources under 64 MiB, preserves the original,
prepares a manually chosen 5–15-second mono 24 kHz PCM WAV, previews both, and
stores them in a separate local IndexedDB database. Delete requires confirmation.
Samples are never added to settings sync, book exports or source control.
The RMS/clipping check detects silence/overload, not actual speech identity or VAD.

Android microphone permissions/WebView recording and operating-system backup exclusions
remain unverified. Do not treat the absence of a feature-level upload as proof that
Android or browser profile backup is disabled.

No narration profile is fabricated from this recording. The UI states that cloning
is unavailable until an offline engine/model is connected. There is no reference
sample from the user, no model installed in this fork and no generated personal
voice result. Expression transfer, accent packs and background cloning are pending.

## Existing architecture retained

Readest React/TypeScript + Rust/Tauri, with an existing Kotlin Android TTS adapter.
Keep the reader and source mapping. System Android TTS can use an installed cloning
engine's voices, but cannot generically turn a reference recording into a voice.
A native inference adapter is needed for a complete in-app workflow. A reference
engine that requires a second app's import screen is not that completed workflow.

## Primary-source review

- Pocket TTS upstream software: https://github.com/kyutai-labs/pocket-tts (MIT).
- Weights: https://huggingface.co/kyutai/pocket-tts (CC BY 4.0, separate consent/use
  conditions). Do not describe the code licence as the model licence.
- Sherpa ONNX reference-audio API: https://k2-fsa.github.io/sherpa/onnx/tts/pocket.html
  documents an offline Pocket adapter and Java/Kotlin examples, no reference text needed.
- Android reference inspected at `40c904924724a738bf2696f9956b84eed4794cf6`:
  https://github.com/The-unknown-Shadowman/PocketTTS-Android-Engine
  Its code is MIT, weights separate. It uses PocketTTS.cpp/ONNX through JNI, supports
  5–15-second WAV references and advertises ARM64 Android API 26+. These are upstream
  statements, not evidence this reader runs that engine or the user's phone passes.

No model weights or private recordings were downloaded. No paid API or hosted
cloning service was enabled. The licence review alone is not a claim that a user
must supply credentials or accept new terms before engineering can continue.

## Exact remaining work

1. Pin a compatible native runtime and model manifest, with attribution and hashes.
2. Add model install/import, engine capability probe, local profile creation and
   cancellation to the Android/Tauri adapter. Keep raw samples private and local.
3. Connect real profile IDs to the existing TTSClient/SpeechProvider and preview
   path. Source anchors, caching and reading positions must remain intact.
4. Generate two distinct authorised voices, compare identity and delivery separately,
   and benchmark RAM, latency, real-time factor and thermal/battery behaviour on the
   actual phone/tablet. Then test screen-off playback, seeking, interruption/resume.
5. Run UI storage/recording tests and Android release acceptance. No new APK is ready.

Current runtime has no adb/emulator/SDK runner. Local Chromium launch fails at an
OS-denied Unix socket (Operation not permitted), so browser tests cannot execute
here. Do not bypass that restriction or mark those tests passed.
