# APP-001 playback repair, 13 November 2026

The signed ARM64 preview is available as [APP001_Reader_Playback_Fix_arm64.apk](https://chatgpt.com/library?file_id=libfile_99923446b4f4819197326e7c9f704a13&account_id=personal). It installs as **Building Hub Reader Playback Fix** with package ID `com.geekdomain.buildinghub.reader.preview.playback`. This creates a separate app library, so import a copy of the book into it.

The previous session corrected disabled hosted voice selection, native voice fallback and silent playback errors. This build also starts section traversal on a blank opening page and shows an actionable message when a run of textless sections reaches the skip limit. Scanned pages still require a text layer.

Built from commit `adac51af87743811561da5fa56e99b7210ea00a6`, tree `6425532046c165138b51a1c27a854f8627d3e205`, with both preview flags and `src-tauri/tauri.playback-preview.conf.json`. The first assembly failed on three Google Maven dependency downloads. A retry succeeded. The final copy strips symbols only from the application native library and preserves its JNI exports, dynamic dependencies and 16 KiB ELF alignment. The four pinned inference libraries and their notices were verified byte for byte against source assets.

- APK size is 190,202,125 bytes, down from 245,473,615 bytes for the previous saved APK.
- APK SHA256 is `78284c21f412447e3c1a2f96395e2c611153364074210e0cdcace2c66e08ee8c`.
- Signer certificate SHA256 is `4d3c7b7475c71c480c88bf74f6ea312a5712ecafbd9292118b5e2daa73730d2b`. This is a new local preview signer. Future updates with the same package ID require this key.
- 15,880 frontend tests passed and 16 were skipped. 33 preview guard tests passed. TypeScript, lint, frontend export and Android assembly passed.
- The final APK passed package identity, signature v2/v3, ZIP integrity, 16 KiB alignment, callback isolation and seven ARM64 library checks.

No Android device was connected. Phone installation, narration and offline acceptance remain pending. Test with a selectable-text chapter and a free phone voice before relying on the preview during travel. The earlier preview and its books can remain installed.

Machine-readable evidence is in [evidence/2026-11-13-playback-repair](evidence/2026-11-13-playback-repair).
