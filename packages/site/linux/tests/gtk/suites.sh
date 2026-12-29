# Sourced by the GTK recipes: their own test suites need a display, which on the judge is a headless Weston.
# The tests that pass on Linux today, of each suite: fewer is a failure. (GTK 3: 191 of 192; GTK 4: 4675 of 4680.)
declare -A KEPT_OK=([gtk3]=191 [gtk4]=4675)
# weston_tests [meson test names]: the native suite. With names, every one of them has to pass.
weston_tests () {
  local dir ok failed; dir=$(ldir)
  cp "$LIBS/../tests/gtk/with-weston.sh" "$dir/"; own "$dir"
  rm -f "$dir/test.log"
  LINUX_ENV="LIMIT=2400 GSETTINGS_BACKEND=memory" run_linux "./with-weston.sh meson test -C build --no-rebuild --num-processes $JOBS -t 3 $* > test.log 2>&1"
  grep -A12 '^Ok:' "$dir/test.log"; grep -E ' (FAIL|TIMEOUT|ERROR) ' "$dir/test.log" | sort -u | head -60
  ok=$(sed -n 's/^Ok: *\([0-9]*\).*/\1/p' "$dir/test.log" | tail -1)
  [ -n "$ok" ] || { echo "FAIL $NAME: the suite did not run"; return 1; }
  if [ $# = 0 ]; then
    [ "$ok" -ge "${KEPT_OK[$NAME]:?no count kept for $NAME}" ] || { echo "FAIL $NAME: $ok tests passed, ${KEPT_OK[$NAME]} are kept"; return 1; }
  else
    failed=$(sed -n 's/^\(Fail\|Timeout\): *\([0-9]*\).*/\2/p' "$dir/test.log" | paste -sd+ | bc)
    [ "$ok" -gt 0 ] && [ "${failed:-0}" = 0 ] || { echo "FAIL $NAME: $ok passed, ${failed:-0} failed"; return 1; }
  fi
}
