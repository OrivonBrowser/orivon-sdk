#!/bin/bash
# libuuid of util-linux 2.40.4, which appstream-glib names ids with. BSD-3-Clause.
NAME=libuuid V=2.40.4 URL=https://codeload.github.com/util-linux/util-linux/tar.gz/refs/tags/v2.40.4 FILE=util-linux-2.40.4.tar.gz
SUM=6b94d1ca33b786cd12e90461a3cac1867e7ad10b469e5bc67f4e8f89e3e03a9d
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
linux () { built linux; }
wasm () { local dir; dir=$(wdir); wasm_env_file; fresh_dir "$dir"; cp -a "$(tree_of)/libuuid/src/." "$dir/"; cp -a "$(tree_of)/include" "$(tree_of)/lib" "$dir/"; own "$dir"
  in_wasm "$dir" "for f in clear compare copy gen_uuid isnull pack parse unpack unparse uuid_time predefined; do \$CC -O2 -D_GNU_SOURCE -DHAVE_UNISTD_H -DHAVE_SYS_FILE_H -DHAVE_LOFF_T -DHAVE_NANOSLEEP -DHAVE_USLEEP -DHAVE_REALLOCARRAY -D_PATH_LOCALSTATEDIR='\"/var\"' -I. -Iinclude -c \$f.c || exit 1; done && \$CC -O2 -D_GNU_SOURCE -DHAVE_NANOSLEEP -DHAVE_USLEEP -DHAVE_REALLOCARRAY -D_PATH_LOCALSTATEDIR='\"/var\"' -I. -Iinclude -c lib/randutils.c lib/md5.c lib/sha1.c && \$AR rcs libuuid.a *.o" > "$dir/make.log" 2>&1 || { first_errors "$dir/make.log"; return 1; }
  mkdir -p "$DEPS/include/uuid" "$DEPS/lib/pkgconfig"; cp "$dir/uuid.h" "$DEPS/include/uuid/" 2>/dev/null || cp "$dir/uuid.h.in" "$DEPS/include/uuid/uuid.h"; cp "$dir/libuuid.a" "$DEPS/lib/"
  printf "prefix=\${pcfiledir}/../..\nlibdir=\${prefix}/lib\nincludedir=\${prefix}/include\nName: uuid\nDescription: uuid\nVersion: 2.40.4\nLibs: -L\${libdir} -luuid\nCflags: -I\${includedir} -I\${includedir}/uuid\n" > "$DEPS/lib/pkgconfig/uuid.pc"; built; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
