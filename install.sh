#!/bin/sh
set -eu
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
case "$0" in
  install.sh|*/install.sh) source_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd) ;;
  *) git clone -q --depth=1 https://github.com/pierrelissope/kiros.git "$scratch/source"
     source_dir="$scratch/source" ;;
esac
cd "$scratch"
if command -v bun >/dev/null 2>&1; then
  bun build --compile "$source_dir/src/cli.ts" --outfile "$scratch/kiros"
elif command -v npx >/dev/null 2>&1; then
  npx --yes --package=bun@1.4.4 -- bun build --compile "$source_dir/src/cli.ts" --outfile "$scratch/kiros"
else
  echo "Install Bun or Node.js with npm, then run this installer again." >&2
  exit 1
fi
bin_dir=${KIROS_BIN_DIR:-"$HOME/.local/bin"}
mkdir -p "$bin_dir"
if [ -e "$bin_dir/kiros" ] && [ ! -f "$bin_dir/.kiros-installed" ]; then
  if [ -e "$bin_dir/kiros.previous" ]; then
    echo "Keep your earlier Kiros executable at a separate path before upgrading." >&2
    exit 1
  fi
  cp -pL "$bin_dir/kiros" "$bin_dir/kiros.previous"
  echo "Saved the previous executable at $bin_dir/kiros.previous"
fi
"$scratch/kiros" install-skills
install -m 755 "$scratch/kiros" "$bin_dir/kiros.new"
mv -f "$bin_dir/kiros.new" "$bin_dir/kiros"
revision=$(git -C "$source_dir" rev-parse --verify HEAD 2>/dev/null || true)
printf '%s\n' "$revision" > "$bin_dir/.kiros-installed"

echo "Ready. Open your agent in a Git repository and ask: Configure Kiros here."
case ":$PATH:" in *":$bin_dir:"*) ;; *) echo "Add $bin_dir to your shell PATH so your agent can find kiros." ;; esac
