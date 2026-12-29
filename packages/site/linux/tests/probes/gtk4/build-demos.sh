#!/bin/bash
# gtk4-demo and gtk4-widget-factory from unmodified source, with the released kit and the gtk4 set.
#   build-demos.sh <gtk source> <native gtk build> <out>
set -e
src=$1 native=$2 out=$3; mkdir -p $out/demo $out/wf
eval "$(ORIVON_BUILD=fork node $SDK linux env)"
CF="$(orivon-pkg-config --static --cflags gtk4 gtk4-unix-print) -DGETTEXT_PACKAGE=\"gtk40\" -I$native -I$src/demos/gtk-demo -I$out/demo -I$src/gtk -I$src -D_GNU_SOURCE"
cp $native/demos/gtk-demo/demos.h $out/demo/
( cd $src/demos/gtk-demo && glib-compile-resources --generate-source --sourcedir=. --target=$out/demo/res.c --c-name gtkdemo demo.gresource.xml )
( cd $src/demos/widget-factory && glib-compile-resources --generate-source --sourcedir=. --target=$out/wf/res.c --c-name widgetfactory widget-factory.gresource.xml )
names=$(python3 -I -c 'import re,sys;t=open(sys.argv[1]).read();a=t.split("demos = files([")[1].split("])")[0];b=t.split("extra_demo_sources = files([")[1].split("])")[0];print(" ".join(re.findall(r"\x27([\w-]+\.c)\x27",a+b))+" pagesetup.c")' $src/demos/gtk-demo/meson.build)
compile () { orivon-cc -O1 $CF -Wno-deprecated-declarations -c "$1" -o "$2"; }
export -f compile; export CF
( cd $src/demos/gtk-demo; for f in $names; do echo "$f $out/demo/${f%.c}.o"; done | xargs -n2 -P3 bash -c 'eval "$(ORIVON_BUILD=fork node $SDK linux env)" >/dev/null; compile "$0" "$1" || echo FAILED $0' )
compile $out/demo/res.c $out/demo/res.o
compile $src/demos/widget-factory/widget-factory.c $out/wf/main.o; compile $out/wf/res.c $out/wf/res.o
