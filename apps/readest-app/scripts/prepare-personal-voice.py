#!/usr/bin/env python3
"""Fetch hash-pinned inference libraries. No credentials, voices or model auto-downloads."""
import argparse, hashlib, pathlib, urllib.request, zipfile

APP = pathlib.Path(__file__).resolve().parents[1]
ROOT = APP.parents[1]
CACHE = ROOT / '.runtime' / 'personal-voice'
BASE = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.1/'
PINS = {
    'sherpa-onnx-2.0.1.aar': 'a8d09d1d32f3eb8520482c6d3d43fae674681c5b050385967c70a3c2c9bf0ee7',
    'sherpa-onnx-native-lib-linux-x64-2.0.1.jar': '744330a68a7024d9412f029c23b06f847b8444787c94e5118e0fdaf1b4b2cb3f',
}
def fetch(name, url=None, digest=None):
    digest = digest or PINS[name]
    CACHE.mkdir(parents=True, exist_ok=True)
    target = CACHE / name
    if not target.is_file() or hashlib.sha256(target.read_bytes()).hexdigest() != digest:
        temp = target.with_suffix('.download')
        try:
            urllib.request.urlretrieve(url or BASE + name, temp)
            if hashlib.sha256(temp.read_bytes()).hexdigest() != digest:
                raise RuntimeError('Published SHA256 mismatch: ' + name)
            temp.replace(target)
        finally:
            temp.unlink(missing_ok=True)
    return target

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--jvm', action='store_true', help='Also prepare Linux JNI smoke-test libraries')
    parser.add_argument('--model', action='store_true', help='Explicitly download the pinned model archive for native tests')
    args = parser.parse_args()
    aar = fetch('sherpa-onnx-2.0.1.aar')
    native = APP / 'src-tauri/plugins/tauri-plugin-native-tts/android/.sherpa'
    native.mkdir(exist_ok=True)
    with zipfile.ZipFile(aar) as archive:
        classes = archive.read('classes.jar')
        (native / 'classes.jar').write_bytes(classes)
        (CACHE / 'sherpa-android-classes.jar').write_bytes(classes)
        for name in archive.namelist():
            if name.startswith('jni/arm64-v8a/') and name.endswith('.so'):
                target = native / 'jniLibs/arm64-v8a' / pathlib.Path(name).name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(archive.read(name))
    (native / 'verified').write_text(PINS[aar.name])
    if args.jvm:
        jar = fetch('sherpa-onnx-native-lib-linux-x64-2.0.1.jar')
        with zipfile.ZipFile(jar) as archive:
            for name in archive.namelist():
                if name.endswith('.so'):
                    target = CACHE / 'linux' / pathlib.Path(name).name
                    target.parent.mkdir(exist_ok=True)
                    target.write_bytes(archive.read(name))
    if args.model:
        name = 'sherpa-onnx-pocket-tts-int8-2026-01-26.tar.bz2'
        fetch(name, 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/' + name,
              'f4da7c7bd465f7b91e89191487fe90504396a51d6f0bcf94d0787633e2657293')
    print('Verified Sherpa 2.0.1 libraries prepared. Model installation is separate.')
if __name__ == '__main__':
    main()
