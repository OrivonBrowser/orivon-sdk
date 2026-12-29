#!/bin/sh
# The judge: GIMP of the Linux build (gimp.sh linux), as tests/run/linux.mjs starts a program. Its folder is found beside this
# script's own place in the work folder ($GIMP_LINUX names the prefix).
prefix=${GIMP_LINUX:?the prefix of the Linux build}
export LD_LIBRARY_PATH="$prefix/lib" XDG_DATA_DIRS="$prefix/share:/usr/share" GIMP3_DIRECTORY="${GIMP_HOME:-$PWD/gimp-home}" BABL_TOLERANCE=0.004 GEGL_USE_OPENCL=no GEGL_THREADS=2
exec "$prefix/bin/gimp-3.0" "$@"
