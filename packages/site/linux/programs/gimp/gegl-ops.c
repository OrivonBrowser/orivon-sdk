// GEGL's operations are modules it opens at run time, and a static program opens none: their bundles are linked in and
// registered when GEGL starts, through a module GEGL never loads from a file.
#include <gegl.h>
#include <gegl-plugin.h>
#include <babl-ext.h>   // written by libs/babl.sh: BABL_EXTENSIONS (X)
#include <gegl-ops.h>   // written by libs/gegl.sh: GEGL_GEGL_BUNDLES (X)

#define DECLARE(name) gboolean gegl_register_##name (GTypeModule *module);
GEGL_BUNDLES (DECLARE)

typedef struct { GTypeModule parent; } LinkedOps;
typedef struct { GTypeModuleClass parent; } LinkedOpsClass;
GType linked_ops_get_type (void);
G_DEFINE_TYPE (LinkedOps, linked_ops, G_TYPE_TYPE_MODULE)

static gboolean
load (GTypeModule *module)
{
#define CALL(name) if (! gegl_register_##name (module)) return FALSE;
  GEGL_BUNDLES (CALL)
  return TRUE;
}

static void linked_ops_init (LinkedOps *self) { }
static void linked_ops_class_init (LinkedOpsClass *klass) { G_TYPE_MODULE_CLASS (klass)->load = load; }

// Registered once babl has started (-Wl,--wrap=babl_init), which GEGL's own start does first and GObject is up for: babl's
// extensions, modules too, and then the operations. gegl_init is no place for it: GEGL starts through its option group.
#define EXTENSION(name) int babl_ext_init_##name (void);
BABL_EXTENSIONS (EXTENSION)
void __real_babl_init (void);

void
__wrap_babl_init (void)
{
  static int done;
  __real_babl_init ();
  if (done++)
    return;
#define START(name) babl_ext_init_##name ();
  BABL_EXTENSIONS (START)
  if (! g_type_module_use (g_object_new (linked_ops_get_type (), NULL)))
    g_printerr ("GEGL: the linked operations did not register\n");
}
