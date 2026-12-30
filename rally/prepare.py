"""Make only the public build accessible. Refuse third-party files."""
from pathlib import Path
import shutil
import sys

root = Path(__file__).resolve().parent
src = Path(sys.argv[1]).resolve()
out = root / "play"
out.mkdir(exist_ok=True)
files = {"index.html","saves.html","saves.js","rc2k.js","rc2k.wasm","rc2k_web_codes.wasm",
         "unzip.js","codes_worker.js","coi-serviceworker.js"}
for name in files:
    f = src/name
    if not f.is_file() or f.is_symlink():
        sys.exit(f"Missing {name}")
    if name != "index.html":
        shutil.copyfile(f, out/name)
page = (src/"index.html").read_text()
anchor = 'printErr: (t) => console.warn(t),'
if page.count(anchor) != 1:
    sys.exit("Check Module.printErr")
page = page.replace(anchor, 'printErr: (t) => window.rallyLine(t),')
page = page.replace('</head>', '<link rel="icon" href="data:,"><link rel="stylesheet" href="/overlay.css">\n</head>')
overlay = """<div id="prestart" hidden>
 <canvas id="cover" hidden></canvas>
 <div id="loading-strip"><div>Cargando…<div id="meter"></div></div><div id="weekly"></div></div>
</div>
<aside id="stage-times" role="status" hidden></aside>
<script src="/capture.js"></script>
<script type="module" src="/arrival.js"></script>"""
page = page.replace('<body>', '<body>\n' + overlay)

# The pilot ships the locally compiled boot code. The import panel belongs to
# the separate vanilla build; the pilot contains no file inputs or drop prompts.
def between(a, b, replacement):
    global page
    if page.count(a) != 1:
        sys.exit("Review Web bootstrap: " + a)
    start = page.index(a)
    stop = page.index(b, start)
    page = page[:start] + replacement + page[stop:]

page = page.replace('Cargando…', 'Loading…')
page = page.replace('Module.ENV.HOME = "/opfs/home";','Module.ENV.HOME = "/opfs/" + INSTALLED[0];')
page = page.replace('<title>', '<link rel="stylesheet" href="/launch.css"><title>')
page = page[:page.index('<title>')] + '<title>Rally Championship Online</title>' + page[page.index('</title>') + len('</title>'):]
between('<div id="panel">', '<script>', (root/'launcher.html').read_text())
between('function status(', '// The ', '')
between('    onExit: async', '  };\n  const ', '''    onExit: () => location.reload(),
    onAbort: () => location.reload(),
''')
between('function unpack(', '</script>', '''import("/launch.js").then(({launcher}) => {
  launcher({installed:INSTALLED, hasInstalledGame, start});
}).catch(() => {
  document.getElementById("note").textContent = "Could not start. Refresh this tab.";
  document.getElementById("go").onclick = () => location.reload();
});
''')
if 'type="file"' in page:
    sys.exit("Unexpected input in launcher")
(out/"index.html").write_text(page)
