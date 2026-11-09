"""Preview callback and branding isolation, without an SDK or personal data."""
import json
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

import preview_guard as guard

A = "{http://schemas.android.com/apk/res/android}"
MANIFEST = '''<manifest xmlns:android="http://schemas.android.com/apk/res/android">
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<application android:label="${buildingHubAppLabel}" android:icon="@mipmap/ic_launcher">
<activity android:name=".MainActivity">
<intent-filter><action android:name="android.intent.action.MAIN" />
<category android:name="android.intent.category.LAUNCHER" /></intent-filter>
<intent-filter><action android:name="android.intent.action.VIEW" />
<data android:scheme="content"/><data android:scheme="file"/>
<data android:host="*"/><data android:mimeType="application/pdf"/></intent-filter>
<intent-filter><action android:name="android.intent.action.SEND"/>
<data android:mimeType="application/epub+zip"/></intent-filter>
<intent-filter><data android:scheme="readest" android:host="auth-callback"/></intent-filter>
<intent-filter><data android:scheme="readest-onedrive" android:host="auth"/></intent-filter>
<intent-filter><data android:scheme="com.googleusercontent.apps.upstream"/></intent-filter>
<intent-filter android:autoVerify="true"><data android:scheme="https"/>
<data android:host="web.readest.com"/></intent-filter>
</activity><provider android:name="androidx.core.content.FileProvider"
android:authorities="${applicationId}.fileprovider"/></application></manifest>'''


class PreviewIsolationTests(unittest.TestCase):
    def test_removes_external_callbacks_preserves_books_launcher_and_private_provider(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, output = Path(tmp) / "main.xml", Path(tmp) / "generated/preview.xml"
            source.write_text(MANIFEST)
            before = source.read_bytes()
            result = guard.prepare_manifest(source, output)
            self.assertEqual(source.read_bytes(), before)
            tree = ET.parse(output)
            self.assertEqual(result["removedIntentFilters"], 4)
            self.assertEqual(len(tree.findall(".//intent-filter")), 3)
            self.assertEqual({d.get(A + "scheme") for d in tree.findall(".//data")
                              if d.get(A + "scheme")}, {"content", "file"})
            self.assertTrue(tree.findall(".//data[@" + A + "mimeType='application/pdf']"))
            self.assertTrue(tree.findall(".//data[@" + A + "mimeType='application/epub+zip']"))
            self.assertEqual(tree.find(".//provider").get(A + "authorities"),
                             "${applicationId}.fileprovider")
            self.assertTrue(tree.findall(".//uses-permission[@" + A +
                                         "name='android.permission.RECORD_AUDIO']"))

    def test_preview_uses_original_neutral_icon_and_splash_theme(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, output = Path(tmp) / "main.xml", Path(tmp) / "preview.xml"
            source.write_text(MANIFEST)
            guard.prepare_manifest(source, output)
            app = ET.parse(output).find("application")
            self.assertEqual(app.get(A + "icon"), "@drawable/building_hub_preview_icon")
            self.assertEqual(app.get(A + "roundIcon"), "@drawable/building_hub_preview_icon")
            self.assertEqual(app.get(A + "theme"), "@style/Theme.BuildingHubPreview")

    def test_preview_overlay_disables_inherited_link_registration_and_updates(self):
        root = Path(__file__).resolve().parents[2]
        conf = json.loads((root / "apps/readest-app/src-tauri/tauri.preview.conf.json").read_text())
        self.assertEqual(conf["plugins"]["deep-link"]["mobile"], [])
        self.assertEqual(conf["plugins"]["deep-link"]["desktop"]["schemes"], [])
        self.assertEqual(conf["plugins"]["updater"]["endpoints"], [])

    def test_package_gate_accepts_book_schemes_and_retained_implementation_namespace(self):
        guard.check_manifest_dump('''E: manifest
E: activity
A: android:name="com.bilingify.readest.MainActivity"
A: android:scheme(0x01010027)="content"
A: android:scheme(0x01010027)="file"
A: android:host(0x01010028)="*"''')

    def test_package_gate_does_not_confuse_browser_visibility_queries_with_link_claims(self):
        guard.check_manifest_dump('''E: manifest
  E: queries
    E: intent
      E: data
        A: android:scheme(0x01010027)="https"
  E: application
    E: activity
      E: intent-filter
        E: data
          A: android:scheme(0x01010027)="content"''')

    def test_package_gate_rejects_any_external_callback_scheme(self):
        for scheme in ["readest", "readest-onedrive", "com.googleusercontent.apps.upstream",
                       "https", "unowned-callback"]:
            with self.subTest(scheme=scheme), self.assertRaisesRegex(guard.GateError, "external URI"):
                guard.check_manifest_dump(f'E: manifest\n  E: application\n    E: activity\n'
                                          f'      E: intent-filter\n        E: data\n'
                                          f'          A: android:scheme(0x01010027)="{scheme}"')

    def test_package_gate_rejects_inherited_web_host(self):
        with self.assertRaisesRegex(guard.GateError, "external URI"):
            guard.check_manifest_dump('E: manifest\n  E: application\n    E: activity\n'
                                      '      E: intent-filter\n        E: data\n'
                                      '          A: android:host(0x01010028)="web.readest.com"')

    def test_package_gate_rejects_missing_manifest_evidence(self):
        with self.assertRaisesRegex(guard.GateError, "manifest"):
            guard.check_manifest_dump("Verification successful")

    def test_preview_bridge_preserves_custom_activity_and_matches_generated_package(self):
        root = Path(__file__).resolve().parents[2]
        android = root / "apps/readest-app/src-tauri/gen/android/app/src"
        bridge = (android / "buildingHubPreview/java/com/bilingify/readest/TauriActivity.kt").read_text()
        conf = json.loads((root / "apps/readest-app/src-tauri/tauri.preview.conf.json").read_text())
        self.assertIn("package com.bilingify.readest", bridge)
        self.assertIn("abstract class TauriActivity : " + conf["identifier"] + ".TauriActivity()", bridge)
        self.assertTrue((android / "main/java" / conf["identifier"].replace(".", "/")).is_dir())
        self.assertIn("class MainActivity : TauriActivity(), KeyDownInterceptor",
                      (android / "main/java/com/bilingify/readest/MainActivity.kt").read_text())

    def test_preview_codegen_resolves_build_config_from_the_unchanged_gradle_namespace(self):
        root = Path(__file__).resolve().parents[2]
        bridge = root / ('apps/readest-app/src-tauri/gen/android/app/src/buildingHubPreview/java/'
                         'com/geekdomain/buildinghub/reader/preview/BuildConfig.kt')
        self.assertIn('typealias BuildConfig = com.bilingify.readest.BuildConfig', bridge.read_text())


if __name__ == "__main__":
    unittest.main()
