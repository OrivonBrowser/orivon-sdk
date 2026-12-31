#!/bin/bash
# all.sh <fork|eh> [steps]: every library in the order they stand on each other. Steps default to fetch wasm; add test-host to run
# the tests (test-linux needs the Linux builds, which the wasm step of most recipes makes).
set -u
export KIND=${1:?fork|eh}; shift
[ $# != 0 ] || set -- fetch wasm
here=$(cd "$(dirname "$0")" && pwd); failed=
for n in zlib expat libpng libjpeg-turbo pcre2 glib dbus wayland wayland-protocols xkeyboard-config xkbcommon freetype pixman fontconfig \
  fribidi harfbuzz cairo pango tiff libwebp gdk-pixbuf graphene libepoxy libxml2 sqlite utf8proc hunspell libdecor atk librsvg shared-mime-info hicolor-icon-theme adwaita-icon-theme \
  gsettings-desktop-schemas; do
  [ -f "$here/$n.sh" ] || continue
  case " ${ORIVON_SKIP:-} " in *" $n "*) continue ;; esac
  # GLib needs fork(), which the eh build does not have: what stands on it is built for fork alone.
  case $KIND:$n in eh:glib | eh:dbus | eh:cairo | eh:pango | eh:gdk-pixbuf | eh:graphene | eh:atk | eh:librsvg) continue ;; esac
  # A run that was stopped goes on where it was: what is marked built is left.
  [ -z "${ORIVON_ONLY_MISSING:-}" ] || [ ! -f "${ORIVON_DEPS:-$W/deps}/$KIND/.built/$n" ] || continue
  bash "$here/$n.sh" "$@" || { echo "all: $n failed"; failed="$failed $n"; }
done
[ -z "$failed" ] || { echo "failed:$failed" >&2; exit 1; }
