"""Supplement the committed package gate with real payload and ELF checks."""
import hashlib, json, struct, sys, zipfile
from pathlib import Path

apk, repo, report = map(Path, sys.argv[1:])
sha = lambda b: hashlib.sha256(b).hexdigest()
license_dir = repo / 'apps/readest-app/src-tauri/plugins/tauri-plugin-native-tts/android/src/main/assets/licenses'
aar = repo / '.runtime/personal-voice/sherpa-onnx-2.0.1.aar'
assert sha(aar.read_bytes()) == 'a8d09d1d32f3eb8520482c6d3d43fae674681c5b050385967c70a3c2c9bf0ee7'
result = {'licenses': [], 'nativeLibraries': [], 'pinnedRuntimeLibraries': []}
with zipfile.ZipFile(apk) as z, zipfile.ZipFile(aar) as runtime:
    for f in sorted(license_dir.iterdir()):
        name = 'assets/licenses/' + f.name
        data = z.read(name)
        assert data == f.read_bytes(), 'Packaged licence differs: ' + name
        result['licenses'].append({'path': name, 'sha256': sha(data), 'bytes': len(data)})
    libs = sorted(n for n in z.namelist() if n.startswith('lib/') and n.endswith('.so'))
    assert libs and all(n.startswith('lib/arm64-v8a/') for n in libs), libs
    assert 'lib/arm64-v8a/libreadestlib.so' in libs
    for n in libs:
        b = z.read(n)
        assert b[:6] == b'\x7fELF\x02\x01', 'Not ELF64 little endian: ' + n
        assert struct.unpack_from('<H', b, 18)[0] == 183, 'Not AArch64: ' + n
        off = struct.unpack_from('<Q', b, 32)[0]
        size, count = struct.unpack_from('<HH', b, 54)
        loads = []
        for i in range(count):
            p = struct.unpack_from('<IIQQQQQQ', b, off + i * size)
            if p[0] == 1:
                assert p[7] >= 16384 and p[2] % p[7] == p[3] % p[7], (n, p)
                loads.append(p[7])
        assert loads, 'No PT_LOAD: ' + n
        result['nativeLibraries'].append({'path': n, 'sha256': sha(b), 'bytes': len(b), 'loadAlignments': loads})
    for n in runtime.namelist():
        if n.startswith('jni/arm64-v8a/') and n.endswith('.so'):
            packaged = 'lib/arm64-v8a/' + Path(n).name
            assert z.read(packaged) == runtime.read(n), 'Runtime library differs: ' + packaged
            result['pinnedRuntimeLibraries'].append(packaged)
    assert len(result['pinnedRuntimeLibraries']) == 4
    model_candidates = [n for n in z.namelist() if n.lower().endswith(('.onnx', '.safetensors', '.pt', '.tar.bz2'))]
    assert not model_candidates, model_candidates
    result['modelWeightFiles'] = model_candidates
    result['audioAssets'] = [n for n in z.namelist() if n.lower().endswith(('.wav', '.pcm', '.mp3', '.m4a', '.ogg'))]
result['gate'] = 'ARM64_ELF_PINNED_RUNTIME_AND_NOTICE_ASSETS_VERIFIED'
result['limits'] = 'Static payload check. Does not establish device runtime, voice identity or privacy acceptance.'
report.parent.mkdir(parents=True, exist_ok=True)
report.write_text(json.dumps(result, indent=2) + '\n')
print(json.dumps(result, indent=2))
