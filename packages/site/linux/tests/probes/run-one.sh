#!/bin/bash
# run-one.sh <arguments of tests/orivon/open.mjs> | <script.mjs> [args]: runs a program in Orivon, or a script that drives
# it, on a display and a session bus of its own, within a time limit. Every probe that opens a tab goes through here. ENV:
# ORIVON (a built browser checkout); OTIME, seconds for the whole run (default 300); PROBE_USER, the user to run as when
# this one is root, since Chromium does not run as root (the work folder must be writable by that user).
set -u
here=$(cd "$(dirname "$0")" && pwd)
export LANG=${LANG:-C.UTF-8}   # a browser in the C locale loses file names that are not ASCII
case ${1:-} in *.mjs) cmd=(node "$@") ;; *) cmd=(node "$here/../orivon/open.mjs" "$@") ;; esac
! command -v xvfb-run > /dev/null || cmd=(xvfb-run -a -s '-screen 0 1920x1200x24' "${cmd[@]}")
! command -v dbus-run-session > /dev/null || cmd=(dbus-run-session -- "${cmd[@]}")
if [ "$(id -u)" = 0 ] && [ -n "${PROBE_USER:-}" ]; then
  home=${TMPDIR:-/tmp}/probe-home; mkdir -p "$home"; chown "$PROBE_USER" "$home"
  previous=
  for a in "$@"; do
    [ "$previous" != --out ] || { mkdir -p "$a" && chown -R "$PROBE_USER" "$a"; }
    previous=$a
  done
  # A file named in the caller's own home, a certificate bundle for one, is closed to the other user.
  for v in $(compgen -e); do case ${!v} in "${HOME:-/root}"/*) unset "$v" ;; esac; done
  cmd=(runuser -u "$PROBE_USER" -- env HOME="$home" PATH="$PATH" "${cmd[@]}")
fi
exec timeout -k 15 "${OTIME:-300}" "${cmd[@]}"
