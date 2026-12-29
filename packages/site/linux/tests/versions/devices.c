/* Asks for a Vulkan device, and says what it was told. */
#include <stdio.h>
#include <vulkan/vulkan.h>

int main (void) {
  VkInstanceCreateInfo info = { .sType = VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO };
  VkInstance instance;
  VkResult made = vkCreateInstance (&info, NULL, &instance);
  uint32_t devices = 0;
  if (made == VK_SUCCESS) vkEnumeratePhysicalDevices (instance, &devices, NULL);
  printf ("instance %d devices %u\n", (int) made, devices);
  return 0;
}
