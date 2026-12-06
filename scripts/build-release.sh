#!/bin/sh
set -eu
project=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
wheel=$1
destination=$2
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) platform=macos-arm64 ;;
  Linux-x86_64) platform=linux-amd64 ;;
  *) echo "Unsupported release builder" >&2; exit 1 ;;
esac
mkdir -p "$destination"
destination=$(cd "$destination" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
python3 -m venv "$work/venv"
"$work/venv/bin/python" -m pip install -q --upgrade pip
"$work/venv/bin/python" -m pip install -q "${wheel}[postgres]" 'pyinstaller>=6.15,<7'
cd "$work"
export PYINSTALLER_CONFIG_DIR="$work/cache"
resources=$("$work/venv/bin/python" -I -c 'from kiros.paths import DATA; assert DATA.name == "_data"; print(DATA)')
"$work/venv/bin/pyinstaller" --noconfirm --clean --onefile --name "kiros-$platform" \
  --add-data "$resources:kiros/_data" --collect-data kiros --collect-data jsonschema_specifications --collect-all fqdn \
  --collect-all psycopg --collect-all psycopg_binary --hidden-import referencing.jsonschema --distpath "$destination" "$project/scripts/entrypoint.py"
"$destination/kiros-$platform" version --json
