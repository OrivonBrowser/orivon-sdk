// The Vulkan driver is linked into the program, so a loader that opens libvulkan.so.1 is answered with it. Linked with
// -Wl,-u,dlclose,--wrap=dlopen,--wrap=dlsym,--wrap=dlclose; every other library is opened as before. -u dlclose pulls the
// C library's own in: with only the wrapped name asked for, a program that nowhere else names it links into an invalid module.
#include <dlfcn.h>
#include <string.h>
#include <vulkan/vulkan.h>

// Declared here: a program that asks for no prototypes compiles this file the same way.
VKAPI_ATTR PFN_vkVoidFunction VKAPI_CALL vkGetInstanceProcAddr(VkInstance instance, const char *name);

static char driver;

void *__real_dlopen(const char *name, int mode);
void *__real_dlsym(void *handle, const char *name);
int __real_dlclose(void *handle);

void *__wrap_dlopen(const char *name, int mode) {
  if (name && strstr(name, "libvulkan.so")) return &driver;
  return __real_dlopen(name, mode);
}
void *__wrap_dlsym(void *handle, const char *name) {
  if (handle == &driver) return (void *)vkGetInstanceProcAddr(NULL, name);
  return __real_dlsym(handle, name);
}
int __wrap_dlclose(void *handle) { return handle == &driver ? 0 : __real_dlclose(handle); }
