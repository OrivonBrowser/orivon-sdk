#!/bin/bash
# dlclose.sh <prefix of gpu/vk/build.sh fork>: a program that links programs/linked/vulkan-dlopen.c and never names dlclose
# itself is a valid module. Needs the C library's env and node.
set -eu
here=$(cd "$(dirname "$0")" && pwd); deps=${1:?prefix}; t=$(mktemp -d); trap 'rm -rf "$t"' EXIT
printf 'int main(void) { return 0; }\n' > "$t/main.c"
export WASIXCC_WASM_EXCEPTIONS=no WASIXCC_PIC=no
wasixcc -O2 -I"$deps/include" -c "$here/../../programs/linked/vulkan-dlopen.c" -o "$t/dlopen.o"
wasixcc -O2 "$t/main.c" "$t/dlopen.o" -Wl,-u,dlclose,--wrap=dlopen,--wrap=dlsym,--wrap=dlclose -L"$deps/lib" -lvulkan -lwayland-client -lffi -lm -o "$t/main.wasm"
node -e 'if (!WebAssembly.validate(require("fs").readFileSync(process.argv[1]))) { console.error("an invalid module"); process.exit(1) }' "$t/main.wasm"
echo "ok: valid"
