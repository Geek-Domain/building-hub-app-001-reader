#!/usr/bin/env python3
"""Fail-closed source and APK checks for APP-001's parallel Android preview.

This is a static package gate, not an install or runtime test. No network needed.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

PREVIEW_ID = "com.geekdomain.buildinghub.reader.preview"
BASELINE_ID = "com.bilingify.readest"
PREVIEW_LABEL = "Building Hub Reader Preview"


class GateError(Exception):
    pass


def require(condition: bool, message: str) -> None:
    if not condition:
        raise GateError(message)


def check_link_value(value: str) -> None:
    value = value.lower()
    require(not (value in {"readest", "readest-onedrive", "readest.com"}
                 or value.endswith(".readest.com")
                 or value.startswith("com.googleusercontent.apps.")),
            f"Preview claims an upstream deep link or OAuth callback: {value}")
    require("${" not in value, "Unresolved preview deep-link placeholder")


def check_source(root: Path) -> dict:
    base = root / "apps/readest-app/src-tauri"
    overlay = json.loads((base / "tauri.preview.conf.json").read_text(encoding="utf-8"))
    primary = json.loads((base / "tauri.conf.json").read_text(encoding="utf-8"))
    gradle = (base / "gen/android/app/build.gradle.kts").read_text(encoding="utf-8")
    manifest = (base / "gen/android/app/src/main/AndroidManifest.xml").read_text(encoding="utf-8")
    require(primary.get("identifier") == BASELINE_ID, "Baseline Tauri app ID unexpectedly changed")
    require(overlay.get("identifier") == PREVIEW_ID, "Preview Tauri ID does not match safe parallel package")
    require(overlay.get("productName") == PREVIEW_LABEL, "Preview product label mismatch")
    require('System.getenv("BUILDING_HUB_PREVIEW") == "1"' in gradle,
            "Gradle lacks explicit BUILDING_HUB_PREVIEW opt-in")
    require(f'"{PREVIEW_ID}"' in gradle and f'"{BASELINE_ID}"' in gradle,
            "Gradle applicationId mapping incomplete")
    require('namespace = "com.bilingify.readest"' in gradle,
            "Kotlin namespace changed unexpectedly")
    require('android:label="${buildingHubAppLabel}"' in manifest,
            "Android application preview label not wired to manifest")
    require('android:label="${buildingHubActivityLabel}"' in manifest,
            "Android launcher activity preview label not wired")
    require('manifestPlaceholders["buildingHubAppLabel"]' in gradle and
            'manifestPlaceholders["buildingHubActivityLabel"]' in gradle,
            "Gradle does not populate preview label placeholders")
    # Tauri merges objects but replaces arrays. Require an explicit mobile
    # override so Android init cannot regenerate upstream callback filters.
    links = overlay.get("plugins", {}).get("deep-link", {})
    require("mobile" in links and "desktop" in links,
            "Preview overlay inherits upstream deep-link registrations")
    require(isinstance(links["mobile"], list), "Invalid preview mobile deep-link list")
    for link in links["mobile"]:
        require(not link.get("appLink", False), "Preview must not claim verified web app links")
        for value in link.get("scheme", []):
            check_link_value(value)
        check_link_value(link.get("host", ""))
    require(links["desktop"] == {"schemes": []}, "Preview inherits desktop OAuth callbacks")
    # Resolve only the explicit preview branches from Gradle. Unknown
    # placeholders fail closed, including after Tauri Android regeneration.
    placeholders = dict(re.findall(
        r'manifestPlaceholders\["([^"]+)"\]\s*=\s*if \(isBuildingHubPreview\) "([^"]+)" else "[^"]*"',
        gradle))
    tree = ET.fromstring(manifest)
    android = "{http://schemas.android.com/apk/res/android}"
    for intent in tree.iter("intent-filter"):
        value = intent.get(android + "autoVerify", "false")
        value = re.sub(r"\$\{([^}]+)\}", lambda m: placeholders.get(m[1], m[0]), value)
        require(value == "false", "Preview must not claim verified web app links")
    for data in tree.iter("data"):
        for attr in ("scheme", "host"):
            value = data.get(android + attr, "")
            value = re.sub(r"\$\{([^}]+)\}", lambda m: placeholders.get(m[1], m[0]), value)
            check_link_value(value)
    return {"gate": "SOURCE_PREVIEW_CONFIG_VERIFIED", "previewId": PREVIEW_ID,
            "baselineId": BASELINE_ID, "label": PREVIEW_LABEL,
            "limits": "Does not prove Tauri/Gradle compilation or Android installation"}


def invoke(args: list[str]) -> str:
    try:
        proc = subprocess.run(args, check=False, capture_output=True, text=True, timeout=120)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise GateError(f"Tool could not run: {args[0]} ({type(exc).__name__})") from exc
    require(proc.returncode == 0,
            f"{Path(args[0]).name} failed (exit {proc.returncode}): {(proc.stderr or proc.stdout)[-500:]}")
    return proc.stdout + "\n" + proc.stderr


def check_apk(apk: Path, aapt2: str, apksigner: str, zipalign: str) -> dict:
    require(apk.is_file(), f"APK not found: {apk}")
    try:
        with zipfile.ZipFile(apk) as archive:
            require(archive.testzip() is None, "APK ZIP member CRC check failed")
            arm64 = [n for n in archive.namelist()
                     if n.startswith("lib/arm64-v8a/") and n.endswith(".so")]
            require(bool(arm64), "No ARM64 native libraries in the APK")
    except (OSError, zipfile.BadZipFile) as exc:
        raise GateError(f"APK archive invalid: {exc}") from exc
    badge = invoke([aapt2, "dump", "badging", str(apk)])
    match = re.search(r"(?m)^package:\s+name='([^']+)'", badge)
    require(match is not None, "aapt2 did not report Android applicationId")
    got_id = match.group(1)
    require(got_id != BASELINE_ID,
            "UNSAFE: APK still uses the installed reader applicationId; do not install")
    require(got_id == PREVIEW_ID, f"Unexpected APK applicationId: {got_id}")
    label = re.search(r"(?m)^application-label:'([^']+)'", badge)
    require(label is not None and label.group(1) == PREVIEW_LABEL,
            "APK launcher label is not Building Hub Reader Preview")
    signing = invoke([apksigner, "verify", "--verbose", "--print-certs", str(apk)])
    require(re.search(r"Verified using v[234] scheme[^\n]*:\s*true", signing, re.I) is not None,
            "APK lacks a verified modern Android signing scheme")
    cert = re.search(r"Signer #1 certificate SHA-256 digest:\s*([0-9a-fA-F:]+)", signing)
    require(cert is not None, "apksigner did not report the signer certificate SHA-256")
    invoke([zipalign, "-c", "-P", "16", "-v", "4", str(apk)])
    manifest = invoke([aapt2, "dump", "xmltree", "--file", "AndroidManifest.xml", str(apk)])
    require(re.search(r"(?m)^\s*E: manifest\b", manifest) is not None,
            "aapt2 did not decode the merged Android manifest")
    require(re.search(r'android:autoVerify(?:\([^)]*\))?\s*=\s*(?:true|"true"|\(type 0x12\)0x[fF]+)',
                      manifest) is None,
            "Preview APK claims verified web app links")
    for value in re.findall(r'android:(?:scheme|host)(?:\([^)]*\))?\s*=\s*"([^"]*)"', manifest):
        check_link_value(value)
    digest = hashlib.sha256()
    with apk.open("rb") as f:
        for block in iter(lambda: f.read(1024 * 1024), b""):
            digest.update(block)
    return {"gate": "STATIC_PREVIEW_APK_VERIFIED", "previewId": got_id,
            "appLabel": label.group(1), "arm64LibraryCount": len(arm64),
            "sizeBytes": apk.stat().st_size, "apkSha256": digest.hexdigest(),
            "signerCertSha256": cert.group(1).replace(":", "").lower(),
            "upstreamDeepLinksAbsent": True,
            "limits": "Not a device, voice quality, privacy or runtime acceptance test"}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="kind", required=True)
    src = sub.add_parser("source", help="Check source and generated Android ID/label hooks")
    src.add_argument("--repo", type=Path, default=Path.cwd())
    apk_p = sub.add_parser("apk", help="Fail-closed ID, label, signature, ZIP and 16KiB checks")
    apk_p.add_argument("apk", type=Path)
    apk_p.add_argument("--aapt2", required=True)
    apk_p.add_argument("--apksigner", required=True)
    apk_p.add_argument("--zipalign", required=True)
    apk_p.add_argument("--report", type=Path)
    opts = parser.parse_args(argv)
    try:
        result = (check_source(opts.repo) if opts.kind == "source" else
                  check_apk(opts.apk, opts.aapt2, opts.apksigner, opts.zipalign))
        data = json.dumps(result, indent=2, sort_keys=True) + "\n"
        if opts.kind == "apk" and opts.report:
            opts.report.parent.mkdir(parents=True, exist_ok=True)
            opts.report.write_text(data, encoding="utf-8")
        sys.stdout.write(data)
        return 0
    except (GateError, OSError, ValueError, ET.ParseError) as exc:
        print(f"PREVIEW GATE FAILED: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
