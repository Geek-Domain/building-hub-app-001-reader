# Android preview isolation validation, 9 November 2026

Status: source changes and local Python checks only. No new APK or Android acceptance.

Base: `8301642951be515b8fe35524d7bc5d8571965667` on
`building-hub/safe-preview-20261109`. Preserve that branch and the installed reader.
Work is saved separately on `building-hub/codex-preview-isolation-20261109`.

## Changes

- Explicit empty Tauri mobile/desktop deep-link overrides prevent inheriting the
  upstream Readest, Google and OneDrive callback registrations during Android init.
- Conditional Gradle manifest placeholders isolate hand-written/generated fallback
  callbacks and web host only when `BUILDING_HUB_PREVIEW=1`. Preview web host is
  `buildinghub-preview.invalid`, with verification disabled. No hosted OAuth setup
  is claimed to work in the preview. Baseline mappings retain the upstream values.
- A preview-only original geometric launcher vector replaces the inherited launcher
  icon through a conditional manifest resource. This is not a complete in-app or
  splash-screen rebranding and has not been rendered or compiled on Android.
- The source gate now checks inherited callbacks, stale generated manifest data,
  unresolved callback placeholders and verified web-link registrations. The APK
  gate decodes the actual merged manifest through `aapt2 dump xmltree` and rejects
  upstream callbacks/hosts and verified web-link claims.

Book content/file MIME associations and the Kotlin namespace are preserved.

## Evidence executed here

This executor is a Linux cloud runtime, not the user's Windows PC. It has no
mounted Windows checkout, PowerShell bridge, Android SDK, ADB, emulator or KVM.
Git CLI is unauthenticated. Six relevant text blobs were recovered via the
authenticated GitHub connection and their Git blob SHA-1 values matched. This is
a partial audit snapshot, not a recovered full repository or Windows worktree.

1. Original committed 12 Python safety tests: all passed before changes.
2. Three new APK callback/host regressions failed against the old verifier because
   it did not inspect merged-manifest deep links. They pass with this change.
3. Source gate with tightened checks rejected the original preview overlay for
   inherited callbacks; it passes after the config/manifest changes.
4. New source/APK autoVerify regression tests failed before their checks and pass
   after them. Final suite: **20 passed**, using synthetic APKs/mocked tool output.
5. Parsed actual manifest XML in both conditional mappings. Preview schemes exclude
   upstream callbacks; baseline scheme values are retained. Both mappings preserve
   `content` and `file` handling. New launcher vector XML parses.

Commands from the repository root:

```sh
python -m unittest discover -s tools/building-hub -p test_preview_guard.py -v
python tools/building-hub/preview_guard.py source --repo .
```

No frontend, Kotlin, Rust, Gradle/AAPT resource build, real APK verifier, device,
voice, privacy or performance acceptance was executed here. Existing native ELF
alignment and model AAR hash checks remain separate requirements; the Python
package gate is not a substitute for them.

## Exact next execution

Use the existing Windows checkout and preserve its uncommitted work and credentials.
Fetch this branch into an isolated owned worktree. Inspect
`apps/readest-app/scripts/worktree-new.ts` before using it: the upstream helper may
base new work on `origin/main` and share generated paths, neither of which should
silently replace this pinned preview base or mutate another checkout's Android gen.
Use an isolated generated Android directory and confirm its physical path.

Follow `android-build.md` with the exact source's frontend export, explicit
`BUILDING_HUB_PREVIEW=1`, and `--config src-tauri/tauri.preview.conf.json` for both
init and build. Run the source gate again after init. Stop if generated files lose
the identity, label, icon or callback isolation hooks. Inspect actual merged
manifest, namespace/class resolution, signer, APK ID, ARM64 ELF alignment and
inference AAR hashes before any installation. Do not reuse the old baseline-ID APK.

Still pending: Windows worktree/build, full applicable repository checks, upstream
in-app/splash/account-flow branding audit, preview signing stability, APK hash and
size, installation alongside the existing reader, preserved books/positions, EPUB
and PDF import, authorised personal voice recording/listening, offline narration,
privacy/backup enforcement, performance and background playback. No paid services,
private recording uploads, baseline deletion, force-push or release is authorised.
