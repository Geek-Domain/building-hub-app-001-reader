![Beta E-Reader for Android, read and listen to EPUB and PDF books](docs/branding/beta-reader.jpg)

# βeta E-Reader

An Android reader for EPUB and PDF books with a personal library, reading themes and optional narration. Geek-Domain maintains this independent modification of [Readest](https://github.com/readest/readest). The original project and contributors retain their respective credits.

## Try the reader

[Download the Android preview (0.12.24)](https://github.com/Geek-Domain/beta-e-reader/releases/download/v0.12.24-beta-reader/Beta-E-Reader-0.12.24-arm64.apk) for ARM64 devices running Android 8 or later. [Release notes and checksums](https://github.com/Geek-Domain/beta-e-reader/releases/tag/v0.12.24-beta-reader) cover the checks performed and remaining limitations. To keep your library, update the existing playback preview in place. Back up your books before testing.

* Swipe right for the next page and left for the previous page in the Android paginated reader. Scrolling mode keeps its usual gestures.
* Select **Resume** to return to your book. Open **Health check** to test audio output or inspect installed offline voices.
* Edge narration uses an online service and sends text for speech synthesis. Choose an installed offline voice for private reading. Voice files and personal recordings are separate from the source distribution.

## Source map

| Directory | Contents |
| --- | --- |
| [Reader](apps/readest-app/src/app/reader) | Page turns, reading controls and narration interface |
| [Library](apps/readest-app/src/app/library) | Bookshelves, import and progress |
| [Speech](apps/readest-app/src/services/tts) | Speech providers, spoken text, pauses and caching |
| [Android](apps/readest-app/src-tauri/gen/android) | Android packaging and launcher resources |
| [Tests](apps/readest-app/src/__tests__) | Reader and speech regression tests |
| [Build tools](tools/building-hub) | Preview identity and packaging checks |

## Build the Android preview

Start with the [upstream development instructions](README.upstream.md#building-from-source). The inherited workspace and dependency names remain in place for compatibility. Initialise the pinned dependencies from the repository root, then apply the reader patch once.

```sh
git submodule update --init --recursive
git -C packages/foliate-js apply ../../patches/foliate-js-tts-header-footer-filter.patch
pnpm install --frozen-lockfile
cd apps/readest-app
export NEXT_PUBLIC_BUILDING_HUB=true
export BUILDING_HUB_PREVIEW=1
export BUILDING_HUB_PLAYBACK_REPAIR=1
pnpm run build-tauri
pnpm exec tauri android build --target aarch64 --config src-tauri/tauri.playback-preview.conf.json
```

Use your own signing key for your own builds. The Android preview uses `com.geekdomain.buildinghub.reader.preview.playback`. Historical [development notes](docs/building-hub) refer to earlier identifiers and builds. They are retained for context.

## Origin and licence

The starting point is [Readest commit 2d003c36](https://github.com/readest/readest/commit/2d003c3671af642c787a2340b1f7f91eb7d13ac0). Changes by Geek-Domain from November 2026 onwards include Android preview isolation, offline narration, Voice Studio, the reading dashboard, custom themes and speech filtering. See [the commit history](https://github.com/Geek-Domain/beta-e-reader/commits) for dated changes.

This project retains the [GNU Affero General Public License](LICENSE), version 3 or later, and the [original documentation and dependency credits](README.upstream.md#license). Third party components retain their own licences. The upstream documentation describes Readest products and services, not releases by Geek-Domain.
