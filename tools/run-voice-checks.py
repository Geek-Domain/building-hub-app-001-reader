#!/usr/bin/env python3
"""Run the isolated voice checks using existing or explicitly prepared free toolchains."""
import argparse, os, pathlib, shutil, subprocess, urllib.parse

root = pathlib.Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--android', action='store_true')
parser.add_argument('--smoke', action='store_true', help='Run actual Linux JNI with the explicitly downloaded model')
parser.add_argument('--tests', help='Optional Gradle test filter')
args = parser.parse_args()
env = os.environ.copy()
if not env.get('JAVA_HOME'):
    choices = sorted((root / '.runtime/toolchain').glob('jdk-17*'))
    if choices:
        env['JAVA_HOME'] = str(choices[-1])
gradle = shutil.which('gradle')
if not gradle:
    gradle = str(root / '.runtime/toolchain/gradle-8.14.3/bin' / ('gradle.bat' if os.name == 'nt' else 'gradle'))
command = [gradle, '--no-daemon', '--gradle-user-home', str(root / '.runtime' / ('gradle-android' if args.android else 'gradle-jvm')), '--max-workers=2']
trust = pathlib.Path('/etc/ssl/certs/java/cacerts')
if trust.is_file():
    command.append('-Djavax.net.ssl.trustStore=' + str(trust))
proxy = urllib.parse.urlparse(env.get('HTTPS_PROXY', ''))
if proxy.hostname:
    for protocol in ('https', 'http'):
        command += [f'-D{protocol}.proxyHost={proxy.hostname}', f'-D{protocol}.proxyPort={proxy.port or 80}']
if args.android:
    env.setdefault('ANDROID_HOME', str(root / '.runtime/android-sdk'))
    project = root / 'tools/personal-voice-android'
    command += [':native-tts:compileDebugKotlin', ':native-tts:testDebugUnitTest']
else:
    project = root / 'tools/personal-voice-jvm'
    command += ['test']
    if args.tests:
        command += ['--tests', args.tests]
if args.smoke:
    archive = root / '.runtime/personal-voice/sherpa-onnx-pocket-tts-int8-2026-01-26.tar.bz2'
    if not archive.is_file():
        parser.error('Run python apps/readest-app/scripts/prepare-personal-voice.py --jvm --model first')
    env['APP001_POCKET_ARCHIVE'] = str(archive)
raise SystemExit(subprocess.call(command, cwd=project, env=env))
