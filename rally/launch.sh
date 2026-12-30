#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
pilot="${1:-test-8392}"
[[ "$pilot" =~ ^[A-Za-z0-9_-]{1,32}$ ]] || exit 2
service=rally-local.service
if ! systemctl --user is-active --quiet "$service"; then
  systemd-run --user --collect --unit="$service" --working-directory="$PWD" "$PWD/local.sh"
fi
url='http://127.0.0.1:8392/'
curl -fsS --retry 12 --retry-connrefused --retry-delay 1 --max-time 2 -o /dev/null "$url"
exec google-chrome-stable --no-first-run --no-default-browser-check --user-data-dir="$PWD/runtime/$pilot" --app="$url"
