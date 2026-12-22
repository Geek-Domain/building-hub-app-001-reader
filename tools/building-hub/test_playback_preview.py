"""Playback repair must install alongside both existing reader packages."""
import json
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import preview_guard as guard

REPAIR_ID = 'com.geekdomain.buildinghub.reader.preview.playback'
REPAIR_LABEL = 'βeta E-Reader'
ROOT = Path(__file__).resolve().parents[2]


class PlaybackPreviewTests(unittest.TestCase):
    def check_apk(self, package=REPAIR_ID, label=REPAIR_LABEL):
        with tempfile.TemporaryDirectory() as tmp:
            apk = Path(tmp) / 'repair.apk'
            with zipfile.ZipFile(apk, 'w') as z:
                z.writestr('lib/arm64-v8a/libdummy.so', b'native')
            outputs = [f"package: name='{package}'\napplication-label:'{label}'\n",
                       'Verified using v2 scheme: true\nSigner #1 certificate SHA-256 digest: ' + 'a' * 64,
                       'E: manifest\n', 'Verification successful']
            def run(args, **kwargs):
                return subprocess.CompletedProcess(args, 0, outputs.pop(0), '')
            with patch('preview_guard.subprocess.run', side_effect=run):
                return guard.check_apk(apk, 'aapt2', 'apksigner', 'zipalign', playback_repair=True)

    def test_repair_apk_identity(self):
        self.assertEqual(self.check_apk()['previewId'], REPAIR_ID)

    def test_repair_rejects_existing_packages_and_wrong_id(self):
        for package in [guard.BASELINE_ID, guard.PREVIEW_ID, 'org.example.fake']:
            with self.subTest(package=package), self.assertRaises(guard.GateError):
                self.check_apk(package)

    def test_repair_rejects_old_preview_label(self):
        with self.assertRaisesRegex(guard.GateError, 'launcher label'):
            self.check_apk(label=guard.PREVIEW_LABEL)

    def test_repair_overlay_and_source_contract(self):
        result = guard.check_source(ROOT, playback_repair=True)
        self.assertEqual(result['previewId'], REPAIR_ID)
        overlay = json.loads((ROOT / 'apps/readest-app/src-tauri/tauri.playback-preview.conf.json').read_text(encoding="utf-8"))
        self.assertEqual(overlay['productName'], REPAIR_LABEL)
        self.assertEqual(overlay['build']['beforeBuildCommand'], '')
        self.assertEqual(overlay['plugins']['deep-link']['mobile'], [])
        self.assertEqual(overlay['plugins']['deep-link']['desktop']['schemes'], [])
        self.assertEqual(overlay['plugins']['updater']['endpoints'], [])

    def test_repair_requires_both_flags_and_uses_exclusive_adapters(self):
        gradle = (ROOT / 'apps/readest-app/src-tauri/gen/android/app/build.gradle.kts').read_text(encoding="utf-8")
        self.assertIn('val isBuildingHubPlaybackRepair = isBuildingHubPreview &&', gradle)
        self.assertIn('System.getenv("BUILDING_HUB_PLAYBACK_REPAIR") == "1"', gradle)
        self.assertIn('if (isBuildingHubPlaybackRepair) "src/buildingHubPlaybackRepair/java"', gradle)
        self.assertIn('else "src/buildingHubPreview/java"', gradle)

    def test_repair_adapters_and_codegen_anchor(self):
        android = ROOT / 'apps/readest-app/src-tauri/gen/android/app/src'
        adapter = android / 'buildingHubPlaybackRepair/java'
        self.assertIn('abstract class TauriActivity : ' + REPAIR_ID + '.TauriActivity()',
                      (adapter / 'com/bilingify/readest/TauriActivity.kt').read_text(encoding="utf-8"))
        self.assertIn('typealias BuildConfig = com.bilingify.readest.BuildConfig',
                      (adapter / Path(REPAIR_ID.replace('.', '/')) / 'BuildConfig.kt').read_text(encoding="utf-8"))
        self.assertTrue((android / 'main/java' / Path(REPAIR_ID.replace('.', '/')) / '.gitkeep').is_file())

    def test_cli_selects_repair_profile(self):
        with patch('preview_guard.check_source', return_value={}) as check:
            self.assertEqual(guard.main(['source', '--repo', str(ROOT), '--playback-repair']), 0)
        check.assert_called_once_with(ROOT, playback_repair=True)


if __name__ == '__main__':
    unittest.main()
