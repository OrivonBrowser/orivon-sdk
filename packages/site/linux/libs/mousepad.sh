#!/bin/bash
# Mousepad 0.6.1, the Xfce text editor: GTK 3 and GtkSourceView 4, with its settings kept in a key file. Its plugins are
# modules loaded at run time, which a static program has none of.
NAME=mousepad V=0.6.1 URL=http://archive.ubuntu.com/ubuntu/pool/universe/m/mousepad/mousepad_0.6.1.orig.tar.bz2 FILE=mousepad-0.6.1.tar.bz2
SUM=560c5436c7bc7de33fbf3e9f6cc545280772ad898dfb73257d86533880ffff36
. "$(dirname "$0")/common.sh"
OPTS="--enable-keyfile-settings --disable-polkit --disable-shortcuts-plugin --disable-gspell-plugin"
fetch_step () { source_tree "$(tree_of)"; }
linux () { need linux gtksourceview && auto_linux_build $OPTS; }
# The libraries of GTK are named under Requires.private, which a static link needs.
# Its resources register themselves from a constructor in a member of the program's own archive that nothing names, so a
# static link leaves them out and the menus come up empty: the link is asked to take the member.
link_resources () {
  local dir; dir=$(wdir)
  in_wasm "$dir" "rm -f mousepad/mousepad && $MAKE_WASM -C mousepad mousepad mousepad_LDFLAGS='-Wl,-u,mousepad_get_resource' > relink.log 2>&1" || { first_errors "$dir/relink.log"; return 1; }
  # What a site ships is the staged file: without this it is the first link, which stops at its first menu.
  cp "$dir/mousepad/mousepad" "$dir/stage/usr/bin/mousepad"
}
wasm () { need wasm gtk3 gtksourceview && auto_wasm_build $OPTS "PKG_CONFIG='pkg-config --static'" && link_resources; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
