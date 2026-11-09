# APP-001: isolated Android preview, 9 November 2026

## Scope and verification status
Source-only preparation on independent branch `building-hub/safe-preview-20261109`, forked from remote `42afea3a4109c6fd3be89f59b5381ad82a363b47`. The original `building-hub/offline-inference-20261109` and installed baseline are untouched. This is **NOT** an Android build or device acceptance.

The existing installed upstream baseline uses `com.bilingify.readest` and the current offline-inference APK uses a different signing certificate. Never attempt to upgrade the baseline with that APK or remove the installed app to bypass the mismatch.

## Reversible candidate
`apps/readest-app/src-tauri/tauri.preview.conf.json` overrides the Tauri identity to **Building Hub Reader Preview** and `com.geekdomain.buildinghub.reader.preview`. It also disables only the redundant pre-build command because the approved Android build process already performs a separate verified frontend build. It does not disable compilation or tests.

A separate package identity should allow independent installation, with a **new, empty application sandbox**. It deliberately does not claim migration of existing books or settings. The existing reader and its storage must remain intact.

## Next executor steps (do not repeat previous source/tests)
1. Make an isolated git worktree/check out `building-hub/safe-preview-20261109`, first checking clean worktree and actual remote SHA. Do not merge into the active offline-inference branch until the preview build has passed.
2. Reuse `docs/building-hub/android-build.md` (approved toolchain, vendor preparation and full static frontend export). From the app workspace, invoke the Tauri Android initialisation/build with **`--config src-tauri/tauri.preview.conf.json`** for BOTH commands. Preserve tracked Android customisations and check the CLI accepts the overlay before changing generated files.
3. Example from the monorepo root, after `pnpm install --frozen-lockfile`, the model preparation, vendors and frontend build:
   ```sh
   pnpm --filter @readest/readest-app exec tauri android init --ci --skip-targets-install --config src-tauri/tauri.preview.conf.json
   pnpm --filter @readest/readest-app exec tauri android build --debug --apk -t aarch64 --ci --config src-tauri/tauri.preview.conf.json
   ```
   Check option syntax with `tauri android init --help`/`build --help` in the pinned CLI version. The blank pre-build command relies on the **same-source** frontend export immediately before packaging.
4. Before offering any APK, inspect the actual **merged Android manifest** and `aapt2 dump badging`; require final package `com.geekdomain.buildinghub.reader.preview`. Check debug certificate, `apksigner verify --print-certs`, ZIP integrity, 16KiB zipalign and native ELF alignment. Any `com.bilingify.readest` package result is a HARD STOP, not a safe preview.
5. On a supported authorised test phone/emulator, separately install the preview **without uninstalling or upgrading** the existing reader. Verify the old reader, its books and reading position remain unchanged before and after; test with non-sensitive/public-domain fixtures. Capture launch, EPUB/PDF import, microphone permission, sample recording, preview, model load, TTS/highlighting, pause/resume, foreground/background and offline behaviour, plus RAM/latency/battery.
6. The internal APK was previously 724,363,320 bytes. Optimise packaging and signing only after runtime acceptance. Keep debug symbols/keystore private and verify AGPL/dependency/model obligations. New neutral icon/brand/trademark removal and a stable owned signing identity remain needed before release.

**Failure recovery:** If Android init or compile fails, save command/log and repo SHA, isolate the change and update the app checkpoint. Do not reset, force push, touch another worker's branch, request paid services or expose private recordings. Until complete mark preview `PREPARED`, not `DONE_VERIFIED`.
