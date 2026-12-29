/* The loader, for the one driver a program is linked with: both calls look a name up among the exports. */
#include "ovk.h"

struct proc { const char *name; PFN_vkVoidFunction at; };
#define P(n) { #n, (PFN_vkVoidFunction)n }
#define ALIAS(n, of) { #n, (PFN_vkVoidFunction)of }
#include "procs.gen.h"

PFN_vkVoidFunction ovk_proc(const char *name) {
  for (size_t i = 0; name && i < sizeof procs / sizeof *procs; i++)
    if (!strcmp(procs[i].name, name)) return procs[i].at;
  return 0;
}
/* The two calls that look names up are not in the table, which they are part of. */
static PFN_vkVoidFunction look(const char *name) {
  if (name && !strcmp(name, "vkGetInstanceProcAddr")) return (PFN_vkVoidFunction)vkGetInstanceProcAddr;
  if (name && !strcmp(name, "vkGetDeviceProcAddr")) return (PFN_vkVoidFunction)vkGetDeviceProcAddr;
  return ovk_proc(name);
}
OVK PFN_vkVoidFunction VKAPI_CALL vkGetInstanceProcAddr(VkInstance instance, const char *name) {
  (void)instance;
  return look(name);
}
OVK PFN_vkVoidFunction VKAPI_CALL vkGetDeviceProcAddr(VkDevice device, const char *name) {
  (void)device;
  return look(name);
}
