#!/bin/sh
set -eu
directory=$(
  path=${SCODE_INSTALL_DIR:-"$HOME/.local/bin"}
  case "$path" in /*) printf '%s' "$path" ;; *) printf '%s/%s' "$PWD" "$path" ;; esac)
target="$directory/scode"

if [ "${1:-}" = "--uninstall" ]; then
  rm -f "$target"
  exit 0
fi

binary=${1:-./dist/scode}
expected=${2:-}
if [ ! -f "$binary" ]; then
  printf '%s\n' 'No se encontró el binario de SCode.' >&2
  exit 1
fi
if [ -n "$expected" ]; then
  if command -v sha256sum >/dev/null 2>&1; then
    hash=$(sha256sum < "$binary")
  else
    hash=$(shasum -a 256 < "$binary")
  fi
  if [ "$(printf '%s' "$hash" | cut -d ' ' -f 1)" != "$expected" ]; then
    printf '%s\n' 'La huella SHA-256 del binario no coincide.' >&2
    exit 1
  fi
fi

mkdir -p "$directory"
temp=$(mktemp "$directory/.scode.XXXXXX")
trap 'rm -f "$temp"' EXIT
trap 'exit 1' HUP INT TERM
cp "$binary" "$temp"
chmod 0755 "$temp"
mv -f "$temp" "$target"
printf '%s\n' "$target"
