# RELINK_SUBST may be a sed expression for the link command, RELINK_EXTRA more to link. Sourced by a recipe: relink_with_dlsyms <meson target> <archive or .ui file>... links a built program again with the table of
# dlsyms.sh, in its wasm build.
relink_with_dlsyms () {
  local target=$1 dir command; shift
  dir=$(wdir); wasm_env_file; cp "$LIBS/exports/dlsyms.sh" "$dir/"; own "$dir/dlsyms.sh"
  local more=; for file in "$@"; do case $file in *.ui) more="$more $dir/src/$file" ;; *) more="$more $dir/build/$file" ;; esac; done
  in_wasm "$dir" "export HOSTRUN_ROOT='$dir' SHIM='$SHIM'; cd build && link=\$(ninja -t commands $target | tail -n 1 | sed '${RELINK_SUBST:-}') &&
    sh ../dlsyms.sh dlsyms.c $target.p/*.o $more && wasixcc -O1 -c dlsyms.c -o dlsyms.o && WASIXCC_RUN_WASM_OPT=yes sh -c \"\$link dlsyms.o ${RELINK_EXTRA:-}\"" > "$dir/relink.log" 2>&1 ||
    { first_errors "$dir/relink.log"; return 1; }
}
