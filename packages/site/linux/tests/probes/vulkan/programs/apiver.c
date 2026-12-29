// A program that asks for Vulkan 1.3 is let in (a 1.1 driver takes any version), and the console says what it got.
#include <stdio.h>
#include <vulkan/vulkan.h>
int main(void) {
  VkApplicationInfo app = { VK_STRUCTURE_TYPE_APPLICATION_INFO, 0, "apiver", 1, 0, 0, VK_API_VERSION_1_3 };
  VkInstanceCreateInfo info = { VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO, 0, 0, &app, 0, 0, 0, 0 };
  VkInstance i; uint32_t n = 1; VkPhysicalDevice gpu; VkPhysicalDeviceProperties p = { 0 };
  int made = vkCreateInstance(&info, 0, &i) == VK_SUCCESS;
  if (made && vkEnumeratePhysicalDevices(i, &n, &gpu) >= 0 && n) vkGetPhysicalDeviceProperties(gpu, &p);
  printf("%s api.newer %u.%u\n", made && VK_API_VERSION_MINOR(p.apiVersion) == 1 ? "ok" : "not ok", VK_API_VERSION_MAJOR(p.apiVersion), VK_API_VERSION_MINOR(p.apiVersion));
  return 0;
}
