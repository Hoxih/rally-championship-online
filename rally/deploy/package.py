"""Stage a reviewed web release from the matching engine build, excluding personal files."""
import hashlib
import os
import json
from pathlib import Path
import shutil
import sys
import tarfile
import tempfile

root = Path(__file__).resolve().parents[1]
engine = Path(sys.argv[1]).resolve()
hostname = os.environ['RALLY_HOSTNAME']
deploy = root / 'deploy'

# This rights-unverified test asset must not enter releases or source archives.
# Fail before staging anything rather than ship a broken reference or infer rights.
local_cover = 'andrew-bolt-boxart.jpg'
cover_pages = [root/'launcher.html', root/'play/index.html',
               *[f for f in (root/'public').iterdir() if f.suffix in ('.html','.css','.js')]]
if (root/'public'/local_cover).exists() or any(
    local_cover in page.read_text() for page in cover_pages if page.is_file()
):
    raise SystemExit('Empaquetado bloqueado: portada de prueba local '+local_cover+
                     '. Verificar permisos de distribución o restaurar cover.svg y retirar el JPEG antes de empaquetar.')

def normalized(member):
    member.uid=member.gid=0
    member.uname=member.gname=''
    member.mode=0o755 if member.isdir() else 0o644
    return member

def put(src, dest):
    if not src.is_file() or src.is_symlink():
        raise ValueError(src)
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src, dest)

def add_source(tar, folder, dest):
    for entry in sorted(folder.rglob('*')) if folder.is_dir() else [folder]:
        if entry.is_symlink() or {'target','node_modules','.git','runtime','dist'} & set(entry.relative_to(engine).parts):
            continue
        if entry.is_file():
            if entry.suffix.lower() in ('.iso','.zip','.log','.sql','.pem','.key','.env','.mp3','.mid','.ogg','.wav'):
                raise ValueError(entry)
            tar.add(entry, arcname=dest+'/'+entry.relative_to(engine).as_posix(), recursive=False)

def content_id(directory):
    digest=hashlib.sha256()
    for f in sorted(directory.rglob('*')):
        if f.is_file():
            digest.update(f.relative_to(directory).as_posix().encode())
            digest.update(hashlib.sha256(f.read_bytes()).digest())
    return digest.hexdigest()[:16]

with tempfile.TemporaryDirectory(dir=root/'runtime') as tmp:
    stage=Path(tmp)
    app=stage/'app'
    for f in ('server.ts','db.ts','accounts.ts','api.ts','package.json','package-lock.json'):
        put(root/f,app/f)
    put(deploy/'health.mjs',app/'health.mjs')
    for f in ('Dockerfile','compose.yaml','install.sh','hba.conf','.dockerignore'):
        put(deploy/f,stage/f)
    (stage/'hostname').write_text(hostname+'\n')
    sql=(root/'001.sql').read_text()
    (stage/'init.sql').write_text("""CREATE ROLE rally LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
REVOKE ALL ON DATABASE rally FROM PUBLIC;
GRANT CONNECT ON DATABASE rally TO rally;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
"""+sql+"""
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO rally;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO rally;
""")
    cover_files=[root/'public'/name for name in ('cover.svg','cover-LICENSE.txt')]
    for f in cover_files:
        put(f,app/'public'/f.name)
    for f in (root/'public').iterdir():
        if f.suffix in ('.js','.css','.html'): put(f,app/'public'/f.name)
    web=engine/'dist/web'
    for f in (root/'play').iterdir():
        if f.suffix not in ('.js','.wasm','.html'): raise ValueError(f)
        if f.name!='index.html' and f.read_bytes()!=(web/f.name).read_bytes():
            raise ValueError('Build mismatch: '+f.name)
        put(f,app/'play'/f.name)
    sources=app/'public'/'source.tar.gz'
    with tarfile.open(sources,'w:gz') as tar:
        for name in ['.cargo/config.toml','Cargo.toml','Cargo.lock','rust-toolchain.toml','LICENSE','README.md',
                     'build.rs','build.sh','src','assets/flags','assets/locale','assets/glyphs','assets/icon.png',
                     'android','tools/web','templates']:
            assert (engine/name).exists(),name
            add_source(tar,engine/name,'engine')
        for item in engine.glob('rc2k_*'):
            if item.is_dir():add_source(tar,item,'engine')
        for item in engine.glob('LICENSE*md'):add_source(tar,item,'engine')
        for item in [*root.glob('build-n*.py'),root/'prepare.py',root/'observe.rs',root/'launcher.html',*root.glob('public/*.js'),*root.glob('public/*.css'),*cover_files,root/'play/index.html']:
            tar.add(item,arcname='rally/'+item.relative_to(root).as_posix())
        tar.add(deploy/'SOURCE.txt',arcname='BUILD.txt')
    put(engine/'LICENSE',app/'public/LICENSE.txt')
    version=content_id(stage)
    (app/'public/release.json').write_text(json.dumps({'version':version}))
    index=app/'play/index.html'
    page=index.read_text().replace('</head>',f'<script>window.rallyRelease="{version}"</script>\n</head>')
    page=page.replace('<button id="go"', '''<p class="disc-info" id="disc-info">First launch · Select your own game ISO in Chrome. Files stay on this device.</p>
    <button id="go"''')
    page=page.replace('</main>','''<footer class="rights">Community port · <a href="/LICENSE.txt">GPL v3+</a> · <a href="/source.tar.gz" download>Source &amp; credits</a></footer>
</main>''')
    assert 'disc-info' in page and 'window.rallyRelease' in page
    index.write_text(page)
    with (app/'public/launch.css').open('a') as css:
        css.write("""
#launch .disc-info{font-size:14px;text-align:center;padding:7px 14px;background:#040d23dc;color:#fff;max-width:94%}
#launch .rights{text-align:center;padding:8px;color:#bcc9db;font-size:13px}
#launch .rights a{color:inherit}
""")
    out=root/'runtime'/('rally-'+version+'.tar.gz')
    with tarfile.open(out,'w:gz') as tar:
        tar.add(stage,arcname='.',filter=normalized)
    print(out.name)
