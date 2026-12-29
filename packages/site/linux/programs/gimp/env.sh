# Sourced: GIMP_ENV is what tests/run/open.mjs needs, after gtk-env.sh.
. "$(dirname "${BASH_SOURCE[0]}")/../gtk-env.sh"
GIMP_ENV=("${GTK_ENV[@]}")
for kv in GIMP3_DATADIR=/orivon/app/share/gimp/3.0 GIMP3_SYSCONFDIR=/orivon/app/etc/gimp/3.0 GIMP3_PLUGINDIR=/orivon/app/lib/gimp/3.0 \
  HOME=/orivon/app/home BABL_TOLERANCE=0.004 GEGL_USE_OPENCL=no GEGL_THREADS=2 GDK_BACKEND=wayland; do GIMP_ENV+=(--env "$kv"); done
