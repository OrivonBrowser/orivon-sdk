#!/bin/bash
# dash, less, vim, htop with the kit, as a developer builds them
: "${SDK:?SDK names bin/orivon-sdk.js}"
export ORIVON_BUILD=fork  # vim asks for wasix-run on PATH
eval "$(node $SDK linux env)"
D=${OUT:-/tmp/probe-term}; mkdir -p $D/out; cd $D
get () { [ -d $2 ] || { mkdir -p $2 && curl -fsSL "$1" | tar xz -C $2 --strip-components=1; }; }
U=http://archive.ubuntu.com/ubuntu/pool/main
get $U/d/dash/dash_0.5.12.orig.tar.gz dash
get $U/l/less/less_590.orig.tar.gz less
get $U/h/htop/htop_3.3.0.orig.tar.gz htop
get https://codeload.github.com/vim/vim/tar.gz/refs/tags/v9.1.0016 vim
echo "== dash"; (cd dash && orivon-configure > c.log 2>&1 && timeout 600 make -j2 > m.log 2>&1 && cp src/dash $D/out/) || echo FAIL dash
echo "== less"; (cd less && LIBS=-ltinfow orivon-configure --with-regex=posix > c.log 2>&1 && timeout 600 make -j2 > m.log 2>&1 && cp less $D/out/) || echo FAIL less
echo "== vim"; (cd vim && ORIVON_CHECKS=run vim_cv_toupper_broken=no vim_cv_terminfo=yes vim_cv_tgetent=zero vim_cv_getcwd_broken=no vim_cv_stat_ignores_slash=no vim_cv_memmove_handles_overlap=yes vim_cv_timer_create=no LIBS=-ltinfow orivon-configure --with-tlib=ncursesw --with-features=huge --disable-gui --without-x --disable-netbeans > c.log 2>&1 && timeout 900 make -j2 > m.log 2>&1 && cp src/vim $D/out/) || echo FAIL vim
echo "== htop"; (cd htop && { [ -x configure ] || ./autogen.sh > a.log 2>&1; } && LIBS=-ltinfow orivon-configure --enable-static > c.log 2>&1 && timeout 600 make -j2 > m.log 2>&1 && cp htop $D/out/) || echo FAIL htop
ls -la $D/out
