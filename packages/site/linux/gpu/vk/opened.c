/* A program's loader that opens libvulkan.so.1 (SDL, GLFW, volk, vulkan.hpp) is answered with the driver linked into the
 * program, as on Linux. Pulled in only by the link flags vulkan.pc gives (--wrap=dlopen,dlsym,dlclose) and only where no
 * object before it wraps them already. */
#include <string.h>
#include "ovk.h"

void *__real_dlopen(const char *name, int mode);
void *__real_dlsym(void *handle, const char *name);
int __real_dlclose(void *handle);

static char driver;

void *__wrap_dlopen(const char *name, int mode) {
  if (name && strstr(name, "libvulkan.so")) return &driver;
  return __real_dlopen(name, mode);
}
void *__wrap_dlsym(void *handle, const char *name) {
  if (handle == &driver) return (void *)ovk_export(name);
  return __real_dlsym(handle, name);
}
int __wrap_dlclose(void *handle) { return handle == &driver ? 0 : __real_dlclose(handle); }
