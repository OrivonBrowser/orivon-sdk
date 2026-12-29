// What SDL, GLFW, volk and vulkan.hpp do: open libvulkan.so.1 and ask it for vkGetInstanceProcAddr. Another library is
// refused as the C library refuses it.
#include <dlfcn.h>
#include <stdio.h>
int main(void) {
  void *h = dlopen("libvulkan.so.1", RTLD_NOW);
  printf("%sok loader.open\n", h ? "" : "not ");
  printf("%sok loader.sym\n", h && dlsym(h, "vkGetInstanceProcAddr") && dlsym(h, "vkCreateInstance") ? "" : "not ");
  printf("%sok loader.close\n", h && dlclose(h) == 0 ? "" : "not ");
  printf("%sok loader.other-refused\n", !dlopen("libother.so", RTLD_NOW) && dlerror() ? "" : "not ");
  return 0;
}
