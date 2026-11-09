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
Fetch this branch into an isolated owned worktree. Inspection of the pinned
`apps/readest-app/scripts/worktree-new.ts` confirmed that it force-removes an
existing destination, rebases onto `origin/main`, runs Android init without the
preview overlay, restores Readest icons, and shares build/signing paths. Do not
run it unchanged for this task. The user's non-destructive pinned-source
instruction takes precedence over the upstream preference for that helper.

On the PC, first inspect `git status --short`, `git worktree list --porcelain`
and local branch/path collisions. Then fetch this branch and use a fresh owned
worktree with its exact verified commit, without reset/rebase/force. Example:

```powershell
$repo = 'C:/Users/Vibes/Documents/Building-Hub/app-001-reader'
$dest = 'C:/Users/Vibes/Documents/Building-Hub/app-001-preview-codex'
git -C $repo fetch origin building-hub/codex-preview-isolation-20261109
# Only after confirming destination and local branch do not already exist:
git -C $repo worktree add -b building-hub/codex-preview-build-20261109 $dest origin/building-hub/codex-preview-isolation-20261109
```

Stop on a collision or unexpected branch head; preserve all existing work.
Initialise pinned submodules, install frozen dependencies and prepare vendors
using the existing build guide in the new worktree. Keep generated Android
files local to that worktree and do not share generated outputs or signing stores
through the upstream helper. Do not copy credentials into source or logs.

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
