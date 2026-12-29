// What a program that asks for more than 1.1 reads: the extension by name, and the error Linux gives for one a driver
// lacks. The device needs a browser, so only the instance is asked here.
#include <stdio.h>
#include <vulkan/vulkan.h>
int main(void) {
  const char *want = "VK_KHR_not_a_real_extension";
  VkApplicationInfo app = { VK_STRUCTURE_TYPE_APPLICATION_INFO, .apiVersion = VK_API_VERSION_1_1 };
  VkInstanceCreateInfo info = { VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO, .pApplicationInfo = &app, .enabledExtensionCount = 1, .ppEnabledExtensionNames = &want };
  VkInstance instance;
  printf("%sok refused.instance-extension-error\n", vkCreateInstance(&info, 0, &instance) == VK_ERROR_EXTENSION_NOT_PRESENT ? "" : "not ");
  return 0;
}
