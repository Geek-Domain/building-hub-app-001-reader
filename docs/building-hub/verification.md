# APP-001 free features and personal inference checkpoint

Event APP-001/2026-11-09/FREE-VOICE/003. Source integration verified; Android release
and user voice acceptance remain pending. Branch: building-hub/offline-inference-20261109.

## Checks observed on this source

| Check | Result |
|---|---|
| Full frontend unit suite | 1297 files passed, 4 skipped; 15867 tests passed, 16 skipped |
| TypeScript and full app lint | Passed; one unchanged informational notice at nativePageTurn.ts:147 |
| Frontend Tauri static export | Passed with NODE_OPTIONS=--max-old-space-size=3072 |
| Actual Android speech module compilation/unit checks | Passed; 27 tests passed, 2 real-model tests skipped |
| Linux native-core/JNI smoke | Six tests passed with pinned real model and generated sine reference |
| Rust mobile bridge | cargo check --locked -p tauri-plugin-native-tts --target aarch64-linux-android passed |
| Modified Rust files | Rustfmt passed |
| Whitespace | git diff --check passed |

The first final frontend build compiled then its TypeScript stage was killed with
exit 137. Retried with a bounded 3072 MB Node heap and it passed including static
export. This does not establish runtime app memory requirements. Tests/checks ran
serially where resource heavy. Gradle harnesses use separate user homes to avoid
cross-run daemon/log collisions.

New regressions were demonstrated failing before their fixes: corrupt model repair,
online Edge catalogue/probe, and browser online fallback. Final focused offline and
Voice Studio tests passed. Studio tests cover preview-before-selection and confirmed
native/local deletion. The full suite includes those tests and the retained reader
behaviour. Mock/controller setup was corrected for the new provider, then rerun.

Actual Android Kotlin compilation uses the pinned production Tauri source and
speech module. Android JVM checks deliberately skip Linux real-model cases, covered
by the separate native run. The synthetic reference smoke produced nonzero PCM:
1553 ms elapsed, first PCM 1447 ms, output duration 2279 ms. These measurements are
for this Linux runner and do not establish voice identity, intelligibility or device
performance. No private user recording was supplied or used.

## Pending release acceptance

No complete integrated APK has been assembled/installed in this checkpoint.
The generated full Android project and NDK are not present in this restored cloud
checkout. Android SDK 36/build-tools 36.0.0 and the isolated module harness are now
available; do not repeat the earlier claim that no native compilation is possible.

Browser capture/import/trim/persistence/delete tests remain unexecuted: Chromium
launch was denied by the runtime's Unix socket policy. No restriction was bypassed.
No emulator/physical device is connected. Android microphone permission, WebView
storage backup exclusions, book narration/highlighting, seek/resume, screen-off
playback, real voice identity/expression and RAM/battery gates remain unverified.

Next: reconstruct the full Android build from the pinned source, package and inspect
the ARM64 APK without replacing the working installation, then run device acceptance
with authorised samples. Preserve the user's books, positions and existing signing
identity. No all-accent pack catalogue or named-person voice is claimed.

Earlier free-feature source evidence remains in evidence/2026-11-09-free-voice.
Current evidence is in evidence/2026-11-09-offline-inference; model/runtime licence
and hash records are in offline-inference-decision.md. No hosted subscription
entitlement was fabricated, no paid model enabled and no secret/sample committed.
