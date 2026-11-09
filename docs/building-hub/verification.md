# APP-001 free features and personal inference checkpoint

Event APP-001/2026-11-09/FREE-VOICE/004. Source integration and internal Android
packaging verified; installation, release and user voice acceptance remain pending. Branch: building-hub/offline-inference-20261109.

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

The complete ARM64 debug APK now assembles. ZIP integrity, v2 signature, 16 KiB ZIP
alignment and all seven packaged ARM64 ELF LOAD alignments pass. The four inference
libraries match the verified AAR byte for byte. The merged manifest has RECORD_AUDIO
and both backup-rule references; compiled rules contain the WebView exclusion.
These are static package checks, not runtime privacy or microphone tests.

APK: 724,363,320 bytes, SHA256
cf6effdf4fce9f1e9d51db4ab93a9f9b0b55ec8f7ee3a5280b97d51348969c4b.
It retains debug symbols, explaining its large size; it is an internal build.
Its certificate differs from the exact verified installed-baseline APK. It cannot
be used as an in-place update. No uninstall, installation or library overwrite was
attempted. Resolve a stable owned signing/identity route before delivery.

The generated project and NDK 28.2.13676358 are restored. Platforms 34/35/36,
build-tools 36 and stable platform-tools are present. An online Gradle wrapper
download timed out; the already verified local archive worked. Existing sharing
and Apple sign-in plugins required SDK 35 and 34. AAPT then exposed a missing
launcher background colour; the small neutral resource fixed it. Full Rust/Android
compilation and assembly then passed. See android-build.md for reconstruction.
ADB devices -l executes and reports no connected device/emulator.

Browser capture/import/trim/persistence/delete tests remain unexecuted: Chromium
launch was denied by the runtime's Unix socket policy. No restriction was bypassed.
No emulator/physical device is connected. Android microphone permission, WebView
storage backup exclusions, book narration/highlighting, seek/resume, screen-off
playback, real voice identity/expression and RAM/battery gates remain unverified.

Next: resolve a stable owned app identity/signing route without replacing the working
baseline, then use a connected Android runner/phone for installation and narration
acceptance with authorised samples. Production size/minification, neutral branding,
all-accent catalogue and named-person voice remain release work. Preserve the
user's books and positions. No ready-to-install replacement is claimed.

Earlier free-feature source evidence remains in evidence/2026-11-09-free-voice.
Current evidence is in evidence/2026-11-09-offline-inference; model/runtime licence
and hash records are in offline-inference-decision.md. No hosted subscription
entitlement was fabricated, no paid model enabled and no secret/sample committed.
