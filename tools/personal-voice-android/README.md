# Personal voice checks

These harnesses compile the actual native TTS plugin against the pinned Tauri
Android source. They do not package the whole app or emulate a phone.

Requirements: Python 3, JDK 17, Gradle 8.14.3, Android platform 36 and build tools
36.0.0 for Android checks, and the recorded Tauri submodule. The runner uses an
existing toolchain or the ignored `.runtime/toolchain` and `.runtime/android-sdk`.
It uses separate Gradle homes for Android/JVM checks. Run these checks sequentially.

From the repository root:

```sh
python apps/readest-app/scripts/prepare-personal-voice.py --jvm --model
python tools/run-voice-checks.py --smoke
python tools/run-voice-checks.py --android
```

The preparation script explicitly downloads and verifies the pinned official
Sherpa AAR, Linux JNI and optional Pocket model. These are free, licensed artefacts;
see docs/building-hub/offline-inference-decision.md for hashes and attribution.
Downloads stay ignored. Never use private samples in committed test fixtures.

The Linux smoke test synthesises from a generated sine reference. Nonzero PCM
proves execution, not a recognisable or intelligible voice. Android JVM tests skip
real-model cases covered by the Linux smoke check. Device and APK acceptance are
separate gates documented in docs/building-hub/voice-engine-status.md.
