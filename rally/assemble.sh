#!/bin/bash
# Use the SDKs from the baseline. Keep the git tree and the two installations clean.
set -euo pipefail
cd "$(dirname "$0")"
root=$(git rev-parse --show-toplevel)
: "${RC2K_NIGHTLY:?see TESTING.md}"
test -d "$HOME/emsdk"
dir=$(mktemp -d /tmp/rally-wasm.XXXXXXXX)
git -C "$root" archive HEAD | tar -xf - -C "$dir"
printf 'Source snapshot: %s\n' "$dir"
python web-build.py "$dir"
python prepare.py "$dir/dist/web"
