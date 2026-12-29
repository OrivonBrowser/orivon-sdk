# Sourced: GTK_ENV is what tests/run/open.mjs needs to find the data gtk-data.sh wrote beside the program.
GTK_ENV=()
for kv in XDG_DATA_DIRS=/orivon/app/share GSETTINGS_SCHEMA_DIR=/orivon/app/share/glib-2.0/schemas FONTCONFIG_FILE=/orivon/app/share/fonts.conf \
  GSETTINGS_BACKEND=keyfile GTK_A11Y=none XKB_CONFIG_ROOT=/orivon/app/share/X11/xkb NO_AT_BRIDGE=1 ORIVON_CALL_CASTS=1 GSK_RENDERER=cairo; do GTK_ENV+=(--env "$kv"); done
