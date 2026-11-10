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
PLAYBACK_REPAIR_ID = PREVIEW_ID + ".playback"
PLAYBACK_REPAIR_LABEL = "Building Hub Reader Playback Fix"
ANDROID = "{http://schemas.android.com/apk/res/android}"


class GateError(Exception):
    pass


def require(condition: bool, message: str) -> None:
    if not condition:
        raise GateError(message)


def prepare_manifest(source: Path, output: Path) -> dict:
    """Derive the preview manifest, retaining book handling and the base source."""
    require(source.resolve() != output.resolve(), "Preview must not overwrite the base manifest")
    ET.register_namespace("android", ANDROID[1:-1])
    ET.register_namespace("tools", "http://schemas.android.com/tools")
    tree = ET.parse(source)
    require(tree.getroot().tag == "manifest", "Invalid Android manifest")
    removed = 0
    for component in tree.iter():
        for intent in list(component.findall("intent-filter")):
            data = intent.findall("data")
            external = any(d.get(ANDROID + "scheme", "") not in ("", "content", "file")
                           or d.get(ANDROID + "host", "") not in ("", "*") for d in data)
            if external or intent.get(ANDROID + "autoVerify") == "true":
                component.remove(intent)
                removed += 1
    app = tree.find("application")
    require(app is not None, "Preview manifest has no application")
    app.set(ANDROID + "icon", "@drawable/building_hub_preview_icon")
    app.set(ANDROID + "roundIcon", "@drawable/building_hub_preview_icon")
    app.set(ANDROID + "theme", "@style/Theme.BuildingHubPreview")
    output.parent.mkdir(parents=True, exist_ok=True)
    tree.write(output, encoding="utf-8", xml_declaration=True)
    return {"gate": "PREVIEW_MANIFEST_PREPARED", "removedIntentFilters": removed}


def check_manifest_dump(dump: str) -> None:
    require(re.search(r"\bE:\s+manifest\b", dump) is not None,
            "aapt2 did not provide a merged Android manifest")
    # Package visibility <queries><intent> entries describe other apps, not
    # callbacks this app claims. Check component intent-filters only.
    elements: list[tuple[int, str]] = []
    for line in dump.splitlines():
        element = re.match(r"^(\s*)E:\s+([\w.-]+)", line)
        if element:
            depth = len(element.group(1))
            while elements and elements[-1][0] >= depth:
                elements.pop()
            elements.append((depth, element.group(2)))
        if not any(name == "intent-filter" for _, name in elements):
            continue
        if ':autoVerify' in line:
            boolean = re.search(r':autoVerify(?:\([^)]*\))?\s*=\s*'
                                r'(?:\(type [^)]+\))?\s*("[^"]*"|\S+)', line)
            value = boolean.group(1).strip('"').lower() if boolean else ''
            is_false = value in ('false', '0') or (
                bool(re.fullmatch(r'0x[0-9a-f]+', value)) and int(value, 16) == 0)
            require(is_false, 'UNSAFE: preview manifest declares a verified app link')
        for attribute, allowed in (("scheme", ("content", "file")), ("host", ("*",))):
            values = re.findall(r":" + attribute + r"(?:\([^)]*\))?=\"([^\"]*)\"", line)
            require(all(v in allowed for v in values),
                    "UNSAFE: preview manifest claims an external URI " + attribute)


def check_source(root: Path, playback_repair: bool = False) -> dict:
    base = root / "apps/readest-app/src-tauri"
    preview_id = PLAYBACK_REPAIR_ID if playback_repair else PREVIEW_ID
    preview_label = PLAYBACK_REPAIR_LABEL if playback_repair else PREVIEW_LABEL
    overlay_name = "tauri.playback-preview.conf.json" if playback_repair else "tauri.preview.conf.json"
    overlay = json.loads((base / overlay_name).read_text(encoding="utf-8"))
    primary = json.loads((base / "tauri.conf.json").read_text(encoding="utf-8"))
    gradle = (base / "gen/android/app/build.gradle.kts").read_text(encoding="utf-8")
    manifest = (base / "gen/android/app/src/main/AndroidManifest.xml").read_text(encoding="utf-8")
    require(primary.get("identifier") == BASELINE_ID, "Baseline Tauri app ID unexpectedly changed")
    require(overlay.get("identifier") == preview_id, "Preview Tauri ID does not match safe parallel package")
    require(overlay.get("productName") == preview_label, "Preview product label mismatch")
    require('System.getenv("BUILDING_HUB_PREVIEW") == "1"' in gradle,
            "Gradle lacks explicit BUILDING_HUB_PREVIEW opt-in")
    require(f'"{preview_id}"' in gradle and f'"{BASELINE_ID}"' in gradle,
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
    require(overlay.get("plugins", {}).get("deep-link", {}).get("mobile") == [],
            "Preview inherits upstream deep-link registrations")
    require(overlay.get("plugins", {}).get("updater", {}).get("endpoints") == [],
            "Preview inherits upstream update endpoints")
    require('"prepare-manifest"' in gradle and 'manifest.srcFile' in gradle,
            "Preview manifest isolation is not wired into Gradle")
    if playback_repair:
        require('val isBuildingHubPlaybackRepair = isBuildingHubPreview &&' in gradle and
                'System.getenv("BUILDING_HUB_PLAYBACK_REPAIR") == "1"' in gradle,
                "Playback repair lacks both explicit opt-in flags")
        require('if (isBuildingHubPlaybackRepair) "src/buildingHubPlaybackRepair/java"' in gradle,
                "Playback repair Java adapter selection missing")
        require(overlay.get("build", {}).get("beforeBuildCommand") == "" and
                overlay.get("plugins", {}).get("deep-link", {}).get("desktop", {}).get("schemes") == [],
                "Playback repair inherits build commands or desktop callback schemes")
    return {"gate": "SOURCE_PREVIEW_CONFIG_VERIFIED", "previewId": preview_id,
            "baselineId": BASELINE_ID, "label": preview_label,
            "limits": "Does not prove Tauri/Gradle compilation or Android installation"}


def invoke(args: list[str]) -> str:
    try:
        proc = subprocess.run(args, check=False, capture_output=True, text=True, timeout=120)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise GateError(f"Tool could not run: {args[0]} ({type(exc).__name__})") from exc
    require(proc.returncode == 0,
            f"{Path(args[0]).name} failed (exit {proc.returncode}): {(proc.stderr or proc.stdout)[-500:]}")
    return proc.stdout + "\n" + proc.stderr


def check_apk(apk: Path, aapt2: str, apksigner: str, zipalign: str,
              playback_repair: bool = False) -> dict:
    preview_id = PLAYBACK_REPAIR_ID if playback_repair else PREVIEW_ID
    preview_label = PLAYBACK_REPAIR_LABEL if playback_repair else PREVIEW_LABEL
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
    require(got_id == preview_id, f"Unexpected APK applicationId: {got_id}")
    label = re.search(r"(?m)^application-label:'([^']+)'", badge)
    require(label is not None and label.group(1) == preview_label,
            f"APK launcher label is not {preview_label}")
    signing = invoke([apksigner, "verify", "--verbose", "--print-certs", str(apk)])
    require(re.search(r"Verified using v[234] scheme[^\n]*:\s*true", signing, re.I) is not None,
            "APK lacks a verified modern Android signing scheme")
    cert = re.search(r"Signer #1 certificate SHA-256 digest:\s*([0-9a-fA-F:]+)", signing)
    require(cert is not None, "apksigner did not report the signer certificate SHA-256")
    merged_manifest = invoke([aapt2, "dump", "xmltree", "--file", "AndroidManifest.xml", str(apk)])
    check_manifest_dump(merged_manifest)
    invoke([zipalign, "-c", "-P", "16", "-v", "4", str(apk)])
    digest = hashlib.sha256()
    with apk.open("rb") as f:
        for block in iter(lambda: f.read(1024 * 1024), b""):
            digest.update(block)
    return {"gate": "STATIC_PREVIEW_APK_VERIFIED", "previewId": got_id,
            "appLabel": label.group(1), "arm64LibraryCount": len(arm64),
            "sizeBytes": apk.stat().st_size, "apkSha256": digest.hexdigest(),
            "signerCertSha256": cert.group(1).replace(":", "").lower(),
            "limits": "Not a device, voice quality, privacy or runtime acceptance test"}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="kind", required=True)
    src = sub.add_parser("source", help="Check source and generated Android ID/label hooks")
    src.add_argument("--playback-repair", action="store_true")
    src.add_argument("--repo", type=Path, default=Path.cwd())
    prepare = sub.add_parser("prepare-manifest", help="Derive a callback-isolated preview manifest")
    prepare.add_argument("--source", required=True, type=Path)
    prepare.add_argument("--output", required=True, type=Path)
    apk_p = sub.add_parser("apk", help="Fail-closed ID, label, signature, ZIP and 16KiB checks")
    apk_p.add_argument("--playback-repair", action="store_true")
    apk_p.add_argument("apk", type=Path)
    apk_p.add_argument("--aapt2", required=True)
    apk_p.add_argument("--apksigner", required=True)
    apk_p.add_argument("--zipalign", required=True)
    apk_p.add_argument("--report", type=Path)
    opts = parser.parse_args(argv)
    try:
        if opts.kind == "source":
            result = check_source(opts.repo, playback_repair=opts.playback_repair)
        elif opts.kind == "prepare-manifest":
            result = prepare_manifest(opts.source, opts.output)
        else:
            result = check_apk(opts.apk, opts.aapt2, opts.apksigner, opts.zipalign,
                               playback_repair=opts.playback_repair)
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
