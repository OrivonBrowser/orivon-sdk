# Sourced by the recipes of X programs: `program_build <folder in the source> [configure argument]...` builds one of them for the
# C library and installs it. Its libraries are linked static, so pkg-config names them all.
KEEP_PROGRAMS=yes
program_build () {
  local sub=$1 log; shift
  log=$(basename "$sub"); [ "$log" != . ] || log=all
  local dir; dir=$(wdir); wasm_env_file; fresh_dir "$dir"; cp -a "$(tree_of)/." "$dir/"; own "$dir"
  in_wasm "$dir" "cd $sub && ./configure $CROSS --prefix=/usr --sysconfdir=/etc --localstatedir=/var PKG_CONFIG='pkg-config --static' CC_FOR_BUILD=cc --with-appdefaultdir=/usr/share/X11/app-defaults $* > '$dir/$log.configure.log' 2>&1 && $MAKE_WASM > '$dir/$log.make.log' 2>&1 && make install DESTDIR='$dir/stage' > '$dir/$log.install.log' 2>&1" ||
    { first_errors "$dir/$log.make.log" "$dir/$log.configure.log" "$dir/$log.install.log"; return 1; }
  install_stage "$dir/stage"
}
