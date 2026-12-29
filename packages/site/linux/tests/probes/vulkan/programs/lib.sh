# Sourced by the scripts of this folder. O: where things are built (default /tmp/vkapps). The kit and its sets come from
# `orivon-sdk linux env`; SDK is the SDK's command (packages/sdk/bin/orivon-sdk.js). Sources are fetched with a pinned SHA-256.
set -eu
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
L=$(cd "$here/../../../.." && pwd); SDK=${SDK:-$L/../../sdk/bin/orivon-sdk.js}; O=${O:-/tmp/vkapps}; S=$O/src
mkdir -p "$S" "$O/out" "$O/wasm"
# $O/over/<build>, where there: the released set with libvulkan.a built from this checkout (gpu/vk/build.sh).
kit() {
  eval "$(ORIVON_BUILD=$1 node "$SDK" linux env)"; export PKG_CONFIG=orivon-pkg-config
  if [ -d "$O/over/$1" ]; then
    export ORIVON_PKG_CONFIG_LIBDIR=${ORIVON_PKG_CONFIG_LIBDIR//$ORIVON_PREFIX/$O/over/$1} ORIVON_PREFIX=$O/over/$1
  fi
  PROTO=$ORIVON_PREFIX/share/wayland-protocols
}
# get <name> <repository> <ref> <sha256>
get() {
  [ -d "$S/$1" ] && return 0
  local f=$S/$1.tar.gz
  [ -f "$f" ] || curl -sSfL --max-time 900 -o "$f" "https://codeload.github.com/$2/tar.gz/$3"
  echo "$4  $f" | sha256sum -c --status - || { echo "$f: not the pinned one" >&2; return 1; }
  mkdir -p "$S/$1" && tar -xzf "$f" -C "$S/$1" --strip-components=1
}
