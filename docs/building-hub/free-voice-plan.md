# APP-001 free features and personal voice implementation

Baseline: Readest 0.12.20, 2d003c3671af642c787a2340b1f7f91eb7d13ac0 (AGPLv3).
Retain React/TypeScript and Tauri. Existing architecture decision remains in live Drive.

1. Add a fork build profile. Unlock device-side cache/downloads, Anki, pairing,
   personal cloud configuration and custom speech/translator configuration without login.
   Preserve hosted authentication, quotas and entitlements. Exclude hosted Readest
   voice catalogue, previews and synthesis from this build, including stale selections.
2. Implement local Voice Studio: recording/import of 30–300 seconds, decoded duration
   validation, source preview, excerpt selection, mono PCM WAV preparation, persistent
   private originals and excerpts, rename/delete. Do not sync voice material.
3. Integrate a lawful offline cloning engine only after checking current primary sources,
   weights/runtime terms and actual Android compatibility. Expose no fictitious voices.
   Record engine limitations and device benchmark blockers honestly.
4. Test boundary cases and existing speech flows, run type/build checks and preserve a
   versioned source branch. No release claim until Android runtime acceptance passes.

The user explicitly requested implementation and independent continuation. No new
foundation selection, discovery round, paid service or private audio upload is needed.
