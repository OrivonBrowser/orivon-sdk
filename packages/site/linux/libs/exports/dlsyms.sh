#!/bin/sh
# dlsyms.sh <out.c> <object, archive or .ui file>...: what -rdynamic and dlopen(NULL) give a program on Linux, for a static program built
# with fork, which has no dynamic loader: a table of the functions the program itself defines, and of those a .ui file names as
# signal handlers, which dlopen(NULL) and dlsym() then answer. GtkBuilder looks its handlers up this way. Link <out.c> with the
# program. Needs llvm-nm.
out=${1:?out.c}; shift
names=$(mktemp) wanted=$(mktemp) defined=$(mktemp) || exit 1
own= libraries=
for file in "$@"; do
  case $file in
    *.ui) sed -n 's/.*handler="\([A-Za-z_][A-Za-z_0-9]*\)".*/\1/p' "$file" >> "$wanted"
      # A class GtkBuilder has not met yet is looked up as its get_type function, named as GTK spells it.
      grep -oE '(class|parent|type-func)="[A-Za-z0-9_]+"' "$file" | cut -d'"' -f2 | awk '{
        out = ""; for (i = 1; i <= length($0); i++) { c = substr($0, i, 1); p = substr($0, i - 1, 1); q = substr($0, i - 2, 1)
          if (i > 1 && c ~ /[A-Z]/ && (p !~ /[A-Z]/ || (i > 3 && p ~ /[A-Z]/ && q ~ /[A-Z]/))) out = out "_"; out = out tolower(c) }
        print out "_get_type" }' >> "$wanted" ;;
    *.a) libraries="$libraries $file" ;;
    *) own="$own $file" ;;
  esac
done
listed () { llvm-nm --defined-only --extern-only "$@" | awk 'NF > 1 && $(NF-1) ~ /^[TW]$/ { print $NF }'; }
# Every function of the program; of the libraries, only those a .ui file names (a handler there can be a static function the
# program registers itself, which is in neither).
listed $own | grep -v -E '^(main$|__|_)' > "$names"
[ -z "$libraries" ] || { listed $libraries | LC_ALL=C sort -u > "$defined"; LC_ALL=C sort -u "$wanted" | LC_ALL=C comm -12 - "$defined" >> "$names"; }
LC_ALL=C sort -u -o "$names" "$names"
{
  echo '#include <dlfcn.h>'
  echo '#include <stddef.h>'
  echo '#include <string.h>'
  sed 's/.*/extern void & ();/' "$names"
  echo 'static const struct { const char *name; void (*address) (); } table[] = {'
  sed 's/.*/  { "&", & },/' "$names"
  echo '  { 0, 0 } };'
  cat <<'C'
static char self;
static const char *error;
void *dlopen (const char *path, int mode) {
  (void) mode;
  if (!path) return &self;
  error = "a program built this way loads no libraries";
  return NULL;
}
int dlclose (void *handle) { (void) handle; return 0; }
char *dlerror (void) { const char *said = error; error = NULL; return (char *) said; }
void *dlsym (void *restrict handle, const char *restrict name) {
  size_t low = 0, high = sizeof table / sizeof *table - 1;
  (void) handle;
  while (low < high) {
    size_t middle = (low + high) / 2;
    int order = strcmp (name, table[middle].name);
    if (order == 0) return (void *) table[middle].address;
    if (order < 0) high = middle; else low = middle + 1;
  }
  error = "no such symbol in the program";
  return NULL;
}
C
} > "$out"
rm -f "$names" "$wanted" "$defined"
