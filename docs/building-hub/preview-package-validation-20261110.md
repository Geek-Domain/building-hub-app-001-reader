# APP-001 preview package validation, 10 November 2026

Static package verification passed. IN_PROGRESS/BLOCKED on device acceptance.

## Source and recovery

The previous preview worktree, toolchain, build logs and final APK were absent
from this runtime. The older dirty checkout was preserved. Recovered 89 missing
Git blobs and reconstructed the exact source tree and commit
fa5c6fc67461dd80158b32e6b2b1dec5d0f97386. The adapted repository worktree helper
initialised six pinned production submodules and public vendor/simplecc assets,
without copying private environment or signing files or rebasing onto main.

Current package source: GitHub commit
70094b6522cc13b0190ec94e946733c007519348 on
building-hub/codex-preview-validation-20261110. Its tree
7447a8716002bf2562b8f06846bd4c03af6b031d exactly matches local build commit
7bba1a2a92224bcd756f06259381bd2bc77adfa4. Four licence/attribution assets and a
one-line Android task-label fix were added after the earlier verified source.
Original branches and
the other conversation's preview-isolation branch remain preserved.

The new assets contain the exact pinned Sherpa Apache 2.0, ONNX Runtime v1.28.2
MIT and existing Readest AGPL texts, with provenance and scope. This is a check
of the known newly added runtimes, not a full transitive release audit. Models
and private recordings are not added by this change.

## Checks

- All 26 safety regression tests pass again, including the original 12 cases.
- The source preview gate passes after Android initialisation.
- Frozen pnpm installation and same-source Tauri frontend static export pass.
- Application Rust formatting passes.
- Earlier unchanged reader frontend evidence remains 15,871 passed,
  16 skipped, plus successful lint/TypeScript. These unchanged checks were not
  rerun for runtime recovery, licence assets or the native task-label change.
- Workspace-wide Rust formatting previously found an unchanged vendored turso
  formatting difference. No vendor formatting was altered. New host Rust
  clippy/unit runs are not claimed by this package milestone.

Official checksum-verified JDK17.0.21+9, Rust1.90.0 plus Android arm64 std,
Gradle8.14.3, SDK34/35/36, build-tools36.0.0, NDKr28c and platform-tools37.0.1
were restored. No SDK licence acceptance records were manufactured. The build
uses one Cargo/Gradle worker, a 1536 MiB Gradle heap, 768 MiB metaspace,
in-process Kotlin, no dev debug info and no incremental Rust cache. Assertions
and overflow checks remain enabled. These settings describe build resources,
not phone performance.

After frontend/vendor/runtime preparation, the actual command is:

```sh
BUILDING_HUB_PREVIEW=1 DBUS_ID=com.geekdomain.buildinghub.reader.preview \
  pnpm --filter @readest/readest-app exec tauri android build \
  --debug --apk -t aarch64 --ci --config src-tauri/tauri.preview.conf.json
```

The committed overlay is required for both init and build. Generated wrapper
scaffolding uses the verified local Gradle archive. Java uses the OS truststore
and current process proxy without saving proxy credentials. Sentry DSN is empty.
No private account environment, voice sample or signing key is source evidence.

Independent review found that the preserved MainActivity used the upstream
app_name resource for Android's recent-apps TaskDescription. The pre-fix compiled
class confirmed that resource lookup. The one-line correction uses the actual
application manifest label through PackageManager, preserving baseline identity
and using the preview label in the fork. The API compatibility review passed.
Physical rendering remains part of device acceptance.

## Package result

Both Android build invocations exited 0. After the first assembly, the reviewed
recent-apps label correction was applied and a cached native/Kotlin assembly
completed. The final APK, not the superseded first output, was checked:

| Field | Verified result |
|---|---|
| Package | com.geekdomain.buildinghub.reader.preview |
| Label | Building Hub Reader Preview |
| APK bytes | 245473615 |
| APK SHA256 | 360544ac3348edc1d2bfb77fcb971e134ae45cdc114c81c2be68a52fb7558243 |
| Signer certificate SHA256 | e1b80c9c207441cb389dc24332cf5d999bca6b8167986944138e40daf75c36c9 |
| Packaging | Internal debug, ARM64, verified modern Android signature |
| ZIP and native alignment | ZIP CRC/16 KiB alignment pass; all 7 ELF libraries have 16 KiB PT_LOAD alignment |
| Runtime provenance | All 4 packaged Sherpa/ONNX libraries byte-match the pinned AAR |
| Licence assets | All 4 assets byte-match the reviewed source texts |

Actual APK decoding independently confirmed preview launcher/icon/splash/theme,
five preview-scoped providers, RECORD_AUDIO, no external callback registrations,
and packaged backup/device-transfer XML excluding app_webview. Personal native
references use noBackupFilesDir in source; privacy enforcement on a device is
still unverified. The bounded model-weight inventory was empty and the only
listed audio asset was the existing silence.mp3. This is not a general proof
about arbitrary renamed files.

All packaged native dependencies resolve to packaged libraries or Android platform
libraries. The APK's app library exports 22 JNI methods in the preview namespace.
Compiled class inspection confirms the preserved custom activity, preview shim,
generated Tauri/Wry hierarchy and corrected PackageManager label call. Before/after
compiled excerpts are saved with the evidence. Physical Recents rendering remains
untested. Known generator-only edits to the tracked base manifest were inspected
and restored after assembly; the derived preview manifest remains callback-free.

Evidence: `evidence/2026-11-10-preview-package/`. The saved artifact is
[APP001_Reader_Preview_20261110_arm64.apk](https://chatgpt.com/library?file_id=libfile_8a88e2ef5f288191a48d623fca0bf82c&account_id=personal).
The save receipt succeeded with local identity metadata applied. Signing is an
internal debug identity, not an accepted production signing/upgrade policy.

## Device acceptance

ADB executes but lists no devices. There is no usable emulator/KVM or connected
Windows development workstation. No APK installation, baseline book/position
comparison, EPUB/PDF runtime check, phone narration, microphone recording,
personal voice identity/expression, privacy, background operation, RAM/latency,
temperature or battery result is claimed. No authorised human reference was
supplied. The earlier Linux synthetic sine JNI smoke is not Android acceptance.

Before installation record the baseline's books, positions and selected storage
folder, then use the preview's empty sandbox and separate public/authorised
fixture copies. Never uninstall the baseline, install a com.bilingify.readest
APK as this preview, or select the baseline's library/data folder. Recheck the
baseline afterwards. Test Samsung and Xiaomi phone/tablet configurations,
recording Android version, ABI and RAM. Personal inference requires API26+
and arm64-v8a.

Test EPUB, text PDF and scanned PDF separately. Scanned-PDF OCR is not established
by this milestone. Install the model explicitly before testing airplane mode.
Exercise microphone grant/denial, record/import, original/excerpt playback,
save/generate/select, book narration, deletion, cancellation and invalid input.
Imported references accept 30 to 300 seconds; native recording caps at 299
seconds. Test both boundary cases. Personal synthesis supplies no word timings,
so sentence highlighting is the expected fallback. Judge identity separately
from cadence, pauses, emphasis and emotional delivery. Test pause/seek/resume,
interruptions, headphones, screen off/background, restart, backup exclusion,
absence from sync and device network behaviour. Record real first-audio time,
real-time factor, peak RAM and battery measurements rather than estimates.

Application completion and release remain blocked until these gates pass.
