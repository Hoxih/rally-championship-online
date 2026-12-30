"""Prepare an isolated build from a clean git archive. Never edit the checkout."""
from pathlib import Path
import os
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
build = Path(sys.argv[1]).resolve()
if root == build or (build / ".git").exists() or " " in str(build):
    sys.exit("Use a separate git archive in a path without spaces")
os.chdir(build)
target = Path("src/programs/race_events.rs")
original = subprocess.check_output(["git", "-C", root, "show", "HEAD:" + str(target)])
anchor = "    if let Some(player) = results.cars.first() {"
source = original.decode()
if source.count(anchor) != 1:
    sys.exit("Re-audit race_ended")
patch = source.replace(anchor, "    report_stage(o, &results);\n" + anchor)
if target.is_symlink() or target.read_bytes()!=original:
    sys.exit("The snapshot must be a clean git archive at HEAD")
target.write_text(patch + "\n" + (root / "rally/observe.rs").read_text())
subprocess.run(["./build.sh", "web"], check=True)
