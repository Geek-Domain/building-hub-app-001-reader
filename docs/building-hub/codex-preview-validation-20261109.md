# APP-001 preview validation, 9 November 2026

IN_PROGRESS. Started from verified commit 8301642951be515b8fe35524d7bc5d8571965667,
tree aa8cfd8ab00abf9dd4f03a4de8c0e6f9a27dc0f9. Working branch is
building-hub/codex-preview-validation-20261109. The installed reader is untouched.

## Recovery and source changes

This session exposes Linux, not the recorded Windows PC. Computer inventory has
no remote Windows connection or tab. The Windows checkout is not mounted, and Git
CLI has no private-repository authentication. The existing cloud checkout was an
older, dirty recovery snapshot. Its files and uncommitted changes were preserved.
Recovered missing source objects through the connected GitHub app, verified every
blob, reconstructed the exact tree and exact commit (including original +0100
metadata), then created a distinct worktree. This is a shallow recovery, not a
claim to have recovered the complete Windows clone/history or its credentials.

Adapted a temporary copy of the repository worktree helper to use the verified
preview ref, skip the unavailable CLI fetch, copy no private environment files,
and defer Android init until its explicit preview overlay/toolchain were ready.
Pinned production submodules were initialised. The first offline pnpm install
could not resolve cached metadata; a frozen-lockfile install succeeded. No app
dependency pins or sign-in stores were changed.

The preview now derives a separate manifest during Gradle configuration, retaining
book VIEW/SEND handlers, permissions and the package-scoped file provider while
removing external OAuth/web registrations. The original source manifest remains
intact. The overlay clears inherited deep links and upstream updater endpoints.
The APK guard inspects the actual merged manifest. Browser visibility queries are
distinguished from component intent-filters; a query does not claim an app link.

Tauri init initially rejected the absent preview Java package directory. A tracked
anchor and preview-only TauriActivity bridge retain the custom reader activity
and R namespace while using Tauri's preview-package JNI classes. A BuildConfig
alias lets Wry's generated logger use the retained Gradle namespace. Init with
BUILDING_HUB_PREVIEW=1 and the overlay now passes; the source gate still passes.
These Kotlin bridges still require the real APK build and device launch checks.

Original geometric book icon, splash and frontend identity replace product
branding in the preview. Upstream copyright, licence and source attribution remain
in About. Upstream automatic/manual update requests and unconfigured account
sign-in are blocked in the fork. Otherwise OAuth could redirect to the installed
reader despite the preview not registering the callback. The UI explains that
account sign-in is not configured; local reading/voices need no account. WebDAV
and explicitly configured custom services are not renamed as hosted entitlements.

## Checks observed before Android packaging

- Original 12 safety regressions passed before changes; expanded suite: 26 passed (22 initial cases plus four reconciled APK-gate cases).
- Full reader suite: 15,871 passed, 16 skipped; 1,297 files passed, 4 skipped.
- TypeScript/full lint passed, with the existing nativePageTurn.ts informational
  notice. Frontend Tauri static export passed with a 3072 MB Node heap.
- New branding/update and OAuth tests failed before their fixes. Manifest,
  callback, query, activity/codegen bridge regressions were demonstrated failing
  before their source fixes, then passed.
- Application Rust formatting passes. Workspace-wide formatting flags one
  unchanged vendored turso decode.rs file. No Rust source was changed or vendor
  formatting overwritten. Native Rust library/device checks are separate gates.
- Source defaults resolve Settings to appConfigDir and Books/Data to appDataDir,
  not a hardcoded shared Readest folder. Custom user-selected folders are explicit;
  do not select the existing reader's folder during preview acceptance.

Official checksum-verified JDK17.0.21+9, Gradle8.14.3, Rust1.90/Android standard
library, SDK34/35/36/build-tools36/NDKr28c and platform-tools37.0.1 were restored.
Public vendor/inference downloads were reused and hash-verified; no sample or
credential was copied. See android-build.md for the archive pins. Java uses the
OS truststore and the current process proxy, never a saved proxy address. Local
Gradle archive avoids the previously observed distribution timeout. Android build
uses the earlier bounded resource recipe: one worker, 1536 MiB Gradle heap,
768 MiB metaspace, in-process Kotlin, dev debug info disabled and incremental off.
Assertions/overflow checks stay enabled. This is a build resource choice, not a
claim about phone RAM, latency or battery.

## Pending

Preview APK compilation, real package identity/signature/native-library/alignment
checks, installation, baseline preservation and runtime acceptance remain pending
at this source milestone. ADB runs but lists no device; /dev/kvm is absent. No
Windows toolchain/device was reached. No authorised personal recording was
provided, so voice identity/expression are not accepted. The earlier synthetic
Linux JNI smoke is historical evidence, not proof this preview ran on Android.
Do not deliver a com.bilingify.readest update, uninstall the existing reader,
erase data, claim migration, publish as finished or invent background test runs.

## Parallel checkpoint reconciliation

During the guarded save, PREVIEW-CODEX/002 already referred to source-only branch
building-hub/codex-preview-isolation-20261109 at
3f4bf2592371d041835052d4b0af71be69a7ff6d. That checkpoint appeared after the initial
read and had 20 static/mock tests, without an SDK build or device acceptance.
The branch is preserved, not reset or merged blindly. Its extra APK callback,
missing-manifest and binary autoVerify cases were audited. Four wrapper-level
regressions were added here; the autoVerify variants failed before their fix,
then all 26 safety tests passed. Queries remain distinct from registrations.

Both approaches isolate inherited callbacks. This branch deliberately registers
no external URI while owned OAuth clients are unconfigured; it also includes the
activity/codegen bridges, frontend branding, account/update guards and executed
frontend checks. Live saves use CODEX-VALIDATION/001 to avoid reusing the other
conversation's event ID. No claim is made that both branch histories were merged.
