# Personal narration implementation status, 9 November 2026

## Implemented, compiled and packaged; device acceptance pending

The existing Readest React/TypeScript, Rust/Tauri and Kotlin foundation is retained.
Voice Studio records through native Android MediaRecorder with a permission callback,
or imports audio. It accepts 30–300-second decoded sources under 64 MiB, preserves
the original and prepares a manually selected 5–15-second mono 24 kHz PCM WAV.
Original/excerpt preview, local IndexedDB storage, export and confirmed deletion
are implemented. Silence/clipping checks do not establish speech identity.

A real Sherpa ONNX 2.0.1 Pocket TTS adapter now installs an explicitly requested,
hash-pinned model, accepts prepared references, generates narration previews and
makes successfully generated profiles selectable in the existing reader speech path.
Local inference failures have no remote fallback. Missing personal profiles fail
explicitly. English is the initial supported narration language. Model repair uses
verified staging and rename rollback; cancellation covers download and generation.

Native references/recordings use noBackupFilesDir. Android backup rules exclude
WebView storage, and generated personal narration bypasses the synced book audio
cache. Device enforcement remains unverified. Native and browser system catalogues
filter network voices in this fork; Edge and hosted Readest voices are disabled.
User-configured services remain explicit optional online configuration.

## Observed evidence

- Actual Android speech module Kotlin compilation and unit checks pass: 27 passed,
  2 skipped. The skipped real-model tests run in the separate Linux harness.
- Six native-core tests pass, including real Sherpa Linux JNI generation and
  corrupted-model repair. The reference is a generated sine wave, not anyone's
  recording. Latest run: 1553 ms elapsed, first PCM 1447 ms, 2279 ms generated audio.
  This proves execution/output, not intelligibility, cloned identity or phone speed.
- Rust mobile bridge cross-check passes for aarch64-linux-android; Rustfmt passes.
- Full frontend checks and exact results are recorded in verification.md.

Sherpa runtime, model hashes, attribution and licence resolution are recorded in
`offline-inference-decision.md`. No personal recording, key or model is committed.
The model download is 98,336,520 bytes, roughly 200 MB unpacked. No paid service was
enabled. Engine installation is a user action, not a hidden startup download.

## Remaining acceptance gates

The complete internal ARM64 debug APK builds and passes static manifest, native
library, alignment and signature checks. Its signing certificate differs from the
installed baseline, so it cannot be used as an in-place update. Resolve a stable
owned signing/identity route without uninstalling the baseline or losing data.
Test actual phone/tablet capture/import, backup rules, preview, profile selection,
book narration, highlighting, seeking, interruption/resume and screen-off playback.
Use two authorised speech references to assess identity and expressive delivery
separately, and benchmark RAM, latency, real-time factor, temperature and battery.
No private recording has been supplied. No named-person voice, accent pack,
expressive-transfer result or finished replacement APK is claimed.

Browser audio/storage tests remain unexecuted because local Chromium launch was
denied by the runtime's Unix socket policy. ADB now runs and reports no emulator or physical device
connected. Compilation and synthetic native tests do not pass these gates.
