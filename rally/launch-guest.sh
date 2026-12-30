#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
exec ./launch.sh "guest-${1:-local}"
