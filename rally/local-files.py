"""Local transport for the owner's clean installation. No archive is kept."""
from pathlib import Path
import sys
from zipfile import ZipFile, ZIP_STORED

# Read only from the private staging directory. Ignore all pilot directories.
root = Path.cwd()
data = root / 'files'
marker = root / 'var' / 'install.cfg'
for d in (root, data, marker.parent):
    if d.is_symlink() or not d.is_dir():
        sys.exit('Falta la instalación local')
if not marker.is_file() or marker.is_symlink():
    sys.exit('Falta el registro de instalación')

def entries(folder):
    for item in sorted(folder.iterdir()):
        if item.is_symlink():
            sys.exit('Enlace no admitido')
        if item.is_dir():
            yield from entries(item)
        elif item.is_file():
            yield item
        else:
            sys.exit('Se esperaba un archivo normal')

# Keep the install marker last: a closed tab can safely repeat a partial copy.
with ZipFile(sys.stdout.buffer, 'w', ZIP_STORED, allowZip64=False) as bundle:
    for src in (*entries(data), marker):
        bundle.write(src, src.relative_to(root).as_posix())
