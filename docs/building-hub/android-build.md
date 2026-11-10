# Reconstructing APP-001 Android packaging

For the current isolated preview, follow
[preview-package-validation-20261110.md](preview-package-validation-20261110.md).
Both Android init and build require `BUILDING_HUB_PREVIEW=1` and
`--config src-tauri/tauri.preview.conf.json`. The baseline commands and branding
status below are historical and must not be used to package a preview with the
installed reader's identity.

Use the saved feature branch and pinned submodules. Keep existing sign-ins, signing
material, installed apps and libraries intact. These commands create an internal
build; successful packaging does not establish device acceptance.

## Environment verified on 9 November 2026

JDK 17.0.21+9, Gradle 8.14.3, Rust 1.90.0 plus aarch64-linux-android standard library,
NDK 28.2.13676358 (r28c), build-tools 36.0.0, Android platforms 34/35/36, and stable
platform-tools 37.0.1. Existing sharing and Apple sign-in plugins require platforms
35 and 34 respectively. SDK archive pins below were checked against Google's
repository2-3.xml over HTTPS; no licence acceptance hashes were fabricated.

| Official archive | Repository SHA1 |
|---|---|
| android-ndk-r28c-linux.zip | a7b54a5de87fecd125a17d54f73c446199e72a64 |
| platform-36_r02.zip | 2c1a80dd4d9f7d0e6dd336ec603d9b5c55a6f576 |
| platform-35_r02.zip | 0bb560a90a7a2cbd0dd8348224d518b638fe7949 |
| platform-34-ext7_r03.zip | 1f2e9478d6a7601425ceaa553311dc43191f103d |
| build-tools_r36_linux.zip | b0b6376977657e8ad9b969bacf4093601da2c6fb |
| platform-tools_r37.0.1-linux.zip | 477254aa5f903c15cf51001717bdf347fb6b53e0 |

Preserve executable modes and symlinks when extracting the official NDK. Resolving
LLVM multicall executable symlinks before invocation can change their command mode.
Use an existing supported SDK installation/SDK Manager where available; read and
comply with its licence terms. Do not edit licence files to fake acceptance.

## Build sequence

Prepare frontend vendors, inference libraries and the verified frontend export
before native packaging. See verification.md for the last observed full checks.

```sh
pnpm install --frozen-lockfile
python apps/readest-app/scripts/prepare-personal-voice.py
pnpm --filter @readest/readest-app setup-vendors
NODE_OPTIONS=--max-old-space-size=3072 pnpm --filter @readest/readest-app build
pnpm --filter @readest/readest-app exec tauri android init --ci --skip-targets-install
pnpm --filter @readest/readest-app exec tauri android build --debug --apk -t aarch64 --ci --config '{"build":{"beforeBuildCommand":""}}'
```

Set JAVA_HOME, ANDROID_HOME and NDK_HOME to their actual installations. Cargo/Rust
must be on PATH. The empty beforeBuildCommand reuses the already verified export
and prevents the upstream source-map upload command from running. Do not skip the
frontend build when source has changed.

The restored cloud runtime uses ignored .runtime caches and a dedicated
GRADLE_USER_HOME. Its generated root Gradle script selects build-tools 36.0.0 for
application/library modules. A Gradle wrapper download timed out; it was pointed at
the already hash-verified local Gradle archive rather than weakening TLS checks.
Java uses the OS truststore and the current configured proxy without credentials
in source. Generated init files are runtime scaffolding; preserve all tracked
Android customisations and never run a blanket checkout/reset over user changes.

AAPT found the adaptive icon's missing ic_launcher_background colour after init.
The small neutral white resource in res/values/launcher_background.xml repairs that
missing definition. New branding and a stable owned signing identity are separate
release work. Do not treat this build as a final distinct product identity.

## Package checks

Use apksigner verify --print-certs, aapt2 dump badging/xmltree, zipalign -c -P 16,
ZIP integrity checks and inspection of the packaged ARM64 inference libraries.
Compare the signing certificate with the exact verified baseline APK before an
upgrade. Never uninstall the baseline or replace the user's books/positions to
work around a mismatch. ADB devices -l now executes here and reports no devices.

The four pinned Sherpa/ONNX ARM64 libraries have 16 KiB ELF LOAD alignment. This
static check does not prove the entire package or a 16 KiB device has passed.
Do not upload private keystores, voice samples or full environment dumps as evidence.
