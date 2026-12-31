// EGL and Vulkan, and no keyboard: built with `orivon-pkg-config --static --libs egl vulkan`, its site asks to store
// nothing when it is installed (result.json holds no question).
#include <EGL/egl.h>
#include <stdio.h>
#include <vulkan/vulkan.h>
int main(void) {
  VkInstance instance;
  VkInstanceCreateInfo info = { VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO };
  eglInitialize(eglGetDisplay(EGL_DEFAULT_DISPLAY), 0, 0);
  printf("%d\n", vkCreateInstance(&info, 0, &instance));
  return 0;
}
