"""Rebuild the local pilot from the working experimental country implementation.

Run from any directory using /usr/bin/python3. Uses only the existing project-local
SDK and reuses its compilation cache. Does not commit or modify pilot save files.
"""
from pathlib import Path
import os
import shutil
import subprocess

import tempfile
import tarfile

online = Path(__file__).resolve().parents[1]
root = online.parent
build = Path(tempfile.mkdtemp(prefix='rally-release-', dir='/tmp'))
if subprocess.check_output(['git', '-C', str(online), 'status', '--porcelain'], text=True).strip():
    raise SystemExit('Commit or remove pending changes before building a release.')
archive = build / 'source.tar'
with archive.open('wb') as stream:
    subprocess.run(['git', '-C', str(online), 'archive', 'HEAD'], stdout=stream, check=True)
with tarfile.open(archive) as source:
    source.extractall(build, filter='data')
archive.unlink()

# Preserve the unidirectional online observer in the generated source snapshot.
p = build / 'src/programs/race_events.rs'
s = p.read_text()
anchor = '    if let Some(player) = results.cars.first() {'
if 'report_stage(o, &results);' not in s:
    assert s.count(anchor) == 1, 'Review the observer integration against this engine revision'
    p.write_text(s.replace(anchor, '    report_stage(o, &results);\n' + anchor) + '\n' + (online / 'rally/observe.rs').read_text())

env = os.environ.copy()
sdk_home = Path((root / 'devkit/build-root').read_text().strip())
env.update(RUSTUP_HOME=str(root / 'devkit/rustup'), CARGO_HOME=str(root / 'devkit/cargo'),
           RUSTUP_TOOLCHAIN='1.100.0', RC2K_NIGHTLY='nightly-2026-10-25',
           HOME=str(sdk_home), CARGO_BUILD_JOBS='6',
           CARGO_TARGET_DIR=str(sdk_home / 'source/target/web'),
           CODES_TARGET_DIR=str(sdk_home / 'source/target/web_codes'))
env['PATH'] = str(root / 'devkit/venv/bin') + ':' + str(root / 'devkit/cargo/bin') + ':' + env['PATH']
for script in ['tools/web/build.sh', 'tools/web/build_codes.sh']:
    subprocess.run(['bash', script], cwd=build, env=env, check=True)
out = build / 'dist/web'
out.mkdir(parents=True, exist_ok=True)
for name in ['index.html', 'saves.html', 'saves.js', 'unzip.js', 'codes_worker.js', 'coi-serviceworker.js']:
    shutil.copy2(build / 'tools/web' / name, out / name)
for name in ['rc2k.js', 'rc2k.wasm']:
    shutil.copy2(Path(env['CARGO_TARGET_DIR']) / 'wasm32-unknown-emscripten/release' / name, out / name)
shutil.copy2(Path(env['CODES_TARGET_DIR']) / 'wasm32-unknown-unknown/release/rc2k_web_codes.wasm', out / 'rc2k_web_codes.wasm')
backup = online / 'rally/runtime/before-nationalities-build'
if (online / 'rally/play').exists() and not backup.exists():
    shutil.copytree(online / 'rally/play', backup)
subprocess.run(['/usr/bin/python3', str(online / 'rally/prepare.py'), str(out)], check=True)
print('Build source:', build)
print('Prepared isolated /play/ build. Pilot storage was not modified.')
