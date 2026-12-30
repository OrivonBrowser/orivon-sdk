// With no instance, vkGetInstanceProcAddr answers for the commands that make one and no other, as Linux's loader does.
#include <stdio.h>
#include <vulkan/vulkan.h>

int main(void) {
  int global = vkGetInstanceProcAddr(0, "vkCreateInstance") && vkGetInstanceProcAddr(0, "vkEnumerateInstanceVersion") && vkGetInstanceProcAddr(0, "vkEnumerateInstanceExtensionProperties");
  int rest = !vkGetInstanceProcAddr(0, "vkDestroyInstance") && !vkGetInstanceProcAddr(0, "vkCreateDevice") && !vkGetInstanceProcAddr(0, "vkQueueSubmit");
  printf("%s loader.global %d\n%s loader.noinstance %d\n", global ? "ok" : "not ok", global, rest ? "ok" : "not ok", rest);
  return 0;
}
