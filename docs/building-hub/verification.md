# APP-001 free feature / Voice Studio source checkpoint

Event APP-001/2026-11-09/FREE-VOICE/001. Work in progress, not an Android release.

- Full unit suite: 1293 files passed, 4 skipped; 15856 tests passed, 16 skipped.
- Final affected tests: 6 files, 79 passed. Includes access, voice source/PCM,
  signed-out offline-download UI, TTS settings and existing voice library tests.
- New access tests first failed on false local entitlements and true hosted-provider
  init. The new offline badge regression failed by finding the Premium badge before
  its condition was corrected. All now pass.
- TypeScript and full app lint passed, with one untouched informational lint notice
  at src/app/reader/utils/nativePageTurn.ts:147.
- Frontend Tauri static export passed. This is not an Android APK build.
- git diff --check passed.
- Browser import/trim/preview/local persistence/delete tests are written but did not
  execute: Chromium launch was denied by the runtime's Unix socket policy.
- No Android instrumentation, microphone capture, offline model, clone identity,
  device performance or new APK acceptance is claimed.

Initial full-suite run was interrupted after vendor/cache setup errors. Prepared
vendor assets, then reran the suite successfully. Initial frontend compilation
completed but its TypeScript stage was killed (exit 137) while other checks ran.
A later standalone frontend build passed. Do not rerun these known passing checks
without a new source change or relevant concern.

Source branch: building-hub/free-voice-20261109. Parent is the original pinned
Readest baseline. No upstream hosted entitlement, quota or billing code was
unlocked. No book, voice recording, key, signing material or model is in the commit.
The fork profile is selected in .env.tauri and .env.web. Hosted remote features
still need replacement/removal in remaining UI paths. See voice-engine-status.md.
