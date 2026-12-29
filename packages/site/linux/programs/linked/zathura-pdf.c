/* zathura loads its PDF plugin with g_module_open from a folder; a static program has no modules, so the plugin is linked in and
 * the three calls are answered for its one file (-Wl,--wrap=). Every other module goes to GLib. */
#include <gmodule.h>
#include <string.h>
#include <zathura/plugin-api.h>

extern const zathura_plugin_definition_t ZATHURA_PLUGIN_DEFINITION_SYMBOL;
#define NAME_OF(x) #x
#define SYMBOL(x) NAME_OF(x)

static char linked_pdf;

GModule *__real_g_module_open(const gchar *file_name, GModuleFlags flags);
gboolean __real_g_module_symbol(GModule *module, const gchar *symbol_name, gpointer *symbol);
gboolean __real_g_module_close(GModule *module);

GModule *__wrap_g_module_open(const gchar *file_name, GModuleFlags flags) {
  if (file_name != NULL && strstr(file_name, "libpdf-poppler") != NULL) return (GModule *)&linked_pdf;
  return __real_g_module_open(file_name, flags);
}

gboolean __wrap_g_module_symbol(GModule *module, const gchar *symbol_name, gpointer *symbol) {
  if (module != (GModule *)&linked_pdf) return __real_g_module_symbol(module, symbol_name, symbol);
  if (strcmp(symbol_name, SYMBOL(ZATHURA_PLUGIN_DEFINITION_SYMBOL)) != 0) return FALSE;
  *symbol = (gpointer)&ZATHURA_PLUGIN_DEFINITION_SYMBOL;
  return TRUE;
}

gboolean __wrap_g_module_close(GModule *module) {
  return module == (GModule *)&linked_pdf ? TRUE : __real_g_module_close(module);
}
