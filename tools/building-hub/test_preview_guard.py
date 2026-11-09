"""No SDK required: negative gate cases use synthetic APKs and mocked tool output."""
from __future__ import annotations
import json
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from preview_guard import PREVIEW_ID, PREVIEW_LABEL, GateError, check_apk, check_source, main


GOOD_BADGE = (f"package: name='{PREVIEW_ID}' versionCode='12020' versionName='0.12.20'\n"
              f"application-label:'{PREVIEW_LABEL}'\n" "sdkVersion:'26'\n")
GOOD_SIGNER = ("Verified using v1 scheme (JAR signing): false\n"
               "Verified using v2 scheme (APK Signature Scheme v2): true\n"
               "Signer #1 certificate SHA-256 digest: " + "a" * 64 + "\n")


class PreviewGateTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.apk = self.root / "reader.apk"
        with zipfile.ZipFile(self.apk, "w") as z:
            z.writestr("AndroidManifest.xml", b"fake binary manifest")
            z.writestr("lib/arm64-v8a/libdummy.so", b"fake native module")
        self.outputs = [GOOD_BADGE, GOOD_SIGNER, "E: manifest\n", "Verification successful\n"]

    def mock_run(self, args, **kwargs):
        n = self.counter
        self.counter += 1
        return subprocess.CompletedProcess(args, 0, self.outputs[n], "")

    def execute(self):
        self.counter = 0
        with patch("preview_guard.subprocess.run", side_effect=self.mock_run):
            return check_apk(self.apk, "aapt2", "apksigner", "zipalign")

    def test_valid_preview(self):
        result = self.execute()
        self.assertEqual(result["previewId"], PREVIEW_ID)
        self.assertEqual(result["arm64LibraryCount"], 1)
        self.assertEqual(result["gate"], "STATIC_PREVIEW_APK_VERIFIED")

    def test_rejects_inherited_callback_in_actual_apk_gate(self):
        self.outputs[2] = ('E: manifest\n  E: application\n    E: activity\n'
                           '      E: intent-filter\n        E: data\n'
                           '          A: android:scheme(0x01010027)="readest"')
        with self.assertRaisesRegex(GateError, 'external URI'):
            self.execute()

    def test_rejects_missing_merged_manifest_in_actual_apk_gate(self):
        self.outputs[2] = 'Verification successful'
        with self.assertRaisesRegex(GateError, 'manifest'):
            self.execute()

    def test_rejects_verified_links_in_actual_apk_gate(self):
        # Also cover the binary boolean spelling printed by real AAPT2.
        for value in ['true', '"true"', '(type 0x12)0xffffffff', '(type 0x12)0x1']:
            with self.subTest(value=value), self.assertRaisesRegex(GateError, 'verified app link'):
                self.outputs[2] = ('E: manifest\n  E: application\n    E: activity\n'
                                   '      E: intent-filter\n'
                                   '        A: android:autoVerify(0x010104ee)=' + value)
                self.execute()

    def test_accepts_explicitly_unverified_book_filter_in_actual_apk_gate(self):
        self.outputs[2] = ('E: manifest\n  E: application\n    E: activity\n'
                           '      E: intent-filter\n'
                           '        A: android:autoVerify(0x010104ee)=(type 0x12)0x0')
        self.assertEqual(self.execute()['previewId'], PREVIEW_ID)

    def test_rejects_installed_baseline_id(self):
        self.outputs[0] = GOOD_BADGE.replace(PREVIEW_ID, "com.bilingify.readest")
        with self.assertRaisesRegex(GateError, "UNSAFE"):
            self.execute()

    def test_rejects_wrong_id(self):
        self.outputs[0] = GOOD_BADGE.replace(PREVIEW_ID, "org.example.fake")
        with self.assertRaisesRegex(GateError, "Unexpected APK"):
            self.execute()

    def test_rejects_old_launcher_label(self):
        self.outputs[0] = GOOD_BADGE.replace(PREVIEW_LABEL, "Readest")
        with self.assertRaisesRegex(GateError, "launcher label"):
            self.execute()

    def test_rejects_missing_signing_scheme(self):
        self.outputs[1] = GOOD_SIGNER.replace(": true", ": false")
        with self.assertRaisesRegex(GateError, "signing scheme"):
            self.execute()

    def test_rejects_missing_certificate(self):
        self.outputs[1] = "Verified using v2 scheme (APK Signature Scheme v2): true\n"
        with self.assertRaisesRegex(GateError, "certificate SHA-256"):
            self.execute()

    def test_rejects_no_arm64_lib(self):
        with zipfile.ZipFile(self.apk, "w") as z:
            z.writestr("assets/only.txt", b"none")
        with self.assertRaisesRegex(GateError, "ARM64"):
            self.execute()

    def test_rejects_corrupt_zip(self):
        self.apk.write_bytes(b"not an apk")
        with self.assertRaisesRegex(GateError, "archive invalid"):
            self.execute()

    def test_rejects_tool_failure(self):
        self.counter = 0
        def fail_second(args, **kwargs):
            n = self.counter
            self.counter += 1
            return subprocess.CompletedProcess(args, 1 if n == 1 else 0,
                                               self.outputs[n], "signature broken" if n == 1 else "")
        with patch("preview_guard.subprocess.run", side_effect=fail_second):
            with self.assertRaisesRegex(GateError, "apksigner failed"):
                check_apk(self.apk, "aapt2", "apksigner", "zipalign")

    def test_rejects_zipalign_failure(self):
        self.counter = 0
        def fail_fourth(args, **kwargs):
            n = self.counter
            self.counter += 1
            return subprocess.CompletedProcess(args, 1 if n == 3 else 0,
                                               self.outputs[n], "Bad alignment" if n == 3 else "")
        with patch("preview_guard.subprocess.run", side_effect=fail_fourth):
            with self.assertRaisesRegex(GateError, "zipalign failed"):
                check_apk(self.apk, "aapt2", "apksigner", "zipalign")

    def test_source_contract(self):
        base = self.root / "apps/readest-app/src-tauri"
        (base / "gen/android/app/src/main").mkdir(parents=True)
        (base / "tauri.conf.json").write_text(json.dumps({"identifier": "com.bilingify.readest"}))
        (base / "tauri.preview.conf.json").write_text(json.dumps({"identifier": PREVIEW_ID,
            "productName": PREVIEW_LABEL, "plugins": {"deep-link": {"mobile": []},
            "updater": {"endpoints": []}}}))
        (base / "gen/android/app/build.gradle.kts").write_text('''namespace = "com.bilingify.readest"
        applicationId = if (System.getenv("BUILDING_HUB_PREVIEW") == "1") { "com.geekdomain.buildinghub.reader.preview" } else { "com.bilingify.readest" }
        manifestPlaceholders["buildingHubAppLabel"] = "Building Hub Reader Preview"
        manifestPlaceholders["buildingHubActivityLabel"] = "Building Hub Reader Preview"
        "prepare-manifest" manifest.srcFile
        ''')
        (base / "gen/android/app/src/main/AndroidManifest.xml").write_text('''<application android:label="${buildingHubAppLabel}" />
        <activity android:label="${buildingHubActivityLabel}"/>''')
        self.assertEqual(check_source(self.root)["gate"], "SOURCE_PREVIEW_CONFIG_VERIFIED")

    def test_source_contract_rejects_unsafe_gradle(self):
        self.test_source_contract()
        p = self.root / "apps/readest-app/src-tauri/gen/android/app/build.gradle.kts"
        p.write_text(p.read_text().replace('System.getenv("BUILDING_HUB_PREVIEW") == "1"', 'false'))
        with self.assertRaisesRegex(GateError, "opt-in"):
            check_source(self.root)


if __name__ == "__main__":
    unittest.main()
