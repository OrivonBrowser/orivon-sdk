#!/bin/bash
# json-c 0.17: the JSON reader swayimg speaks to a compositor with. MIT.
NAME=json-c V=0.17 URL=https://codeload.github.com/json-c/json-c/tar.gz/refs/tags/json-c-0.17-20230812 FILE=json-c-0.17.tar.gz
SUM=024d302a3aadcbf9f78735320a6d5aedf8b77876c8ac8bbb95081ca55054c7eb
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
OPTS="-DBUILD_SHARED_LIBS=OFF -DBUILD_TESTING=OFF -DBUILD_APPS=OFF -DDISABLE_WERROR=ON"
# json-glib, which a program may link too, has functions of the same names: whatever is compiled against these headers
# takes the same flags.
WASM_OPTS="-DCMAKE_C_FLAGS='-Djson_object_equal=json_c_object_equal -Djson_object_get_type=json_c_object_get_type -Djson_object_iter_next=json_c_object_iter_next'"
linux () { cmake_linux_build $OPTS; }
wasm () { cmake_wasm_build $OPTS "$WASM_OPTS"; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
