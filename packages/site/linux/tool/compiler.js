// @ts-check
// How a project's build is given the kit's compiler: as meson reads it, and with precompiled headers read as text.
// The kit's compiler compiles some files a second time with a flag the header was not made with, and clang then refuses the
// precompiled header. The build systems put it in front of every source, which may name nothing of it, so it stays in front,
// as the header itself. For CMake, cmake/static.cmake does this.

/** For qmake: what a source is compiled with where the project has a precompiled header. */
export const PCH_AS_TEXT = ['C', 'CXX'].map((lang) => `QMAKE_${lang}FLAGS_USE_PRECOMPILE=-Xclang -include -Xclang \${QMAKE_PCH_INPUT}`)

/**
 * Meson reads a compiler's version from the first number it prints, and the kit's prints its driver's before clang's: a
 * project that asks for C17 or C++20 was told that this compiler has neither. It also writes the C++ library a .pc file
 * names as a path in the sysroot it was shown, and in the fork build a program with C++ in it is linked with another one's.
 * It names a precompiled header by the made file alone, so what is made is then a line that includes the header.
 */
export const compiler = (/** @type {string} */ name) => `#!/bin/sh
if [ "$*" = --version ]; then ${name} --version | sed '1,/clang version/{/clang version/!d;}'; exit; fi
made= header= last=
for arg do
  shift
  case $last in
    -o) made=$arg ;;
    -c) header=$arg ;;
    -include-pch) last=; set -- "$@" -Xclang -include -Xclang "$arg"; continue ;;
  esac
  last=$arg
  case $arg in */sysroots/*/libc++.a) arg=-lc++ ;; */sysroots/*/libc++abi.a) arg=-lc++abi ;; -include-pch) continue ;; esac
  set -- "$@" "$arg"
done
case $made in *.pch) ;; *) exec ${name} "$@" ;; esac
${name} "$@" || exit
case $header in /*) ;; *) header=$PWD/$header ;; esac
printf '#include "%s"\\n' "$header" > "$made"
`
