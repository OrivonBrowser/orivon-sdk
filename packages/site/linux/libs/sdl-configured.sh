# sdl_configured <SDL's build folder> <name>...: SDL's CMake leaves out what it does not find and says so in configure.log
# alone, and every program of the archive then lacks it. The configured header says what is in; a name it lacks stops the recipe.
sdl_configured () {
  local dir=$1 name headers lacks=; shift
  headers=$(find "$dir/build" -name SDL_build_config.h -o -name SDL_config.h 2> /dev/null)
  [ -n "$headers" ] || { echo "$(basename "$0" .sh): SDL wrote no configured header under $dir/build" >&2; return 1; }
  # shellcheck disable=SC2086
  for name; do grep -qsE "^#define $name( |\$)" $headers || lacks="$lacks $name"; done
  [ -z "$lacks" ] || { echo "$(basename "$0" .sh): SDL is configured without$lacks, so programs would lack it: $dir/configure.log says why" >&2; return 1; }
}
