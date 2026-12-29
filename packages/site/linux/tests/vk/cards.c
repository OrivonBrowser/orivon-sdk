/* Every physical device there is, and a device made on each in turn: a computer with two cards has two. */
#include <stdio.h>
#include <vulkan/vulkan.h>

int main(void) {
  VkInstance instance;
  if (vkCreateInstance(&(VkInstanceCreateInfo){ .sType = VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO }, 0, &instance)) return 1;
  VkPhysicalDevice gpus[4];
  uint32_t n = 4;
  if (vkEnumeratePhysicalDevices(instance, &n, gpus)) return 2;
  for (uint32_t i = 0; i < n; i++) {
    VkPhysicalDeviceProperties p;
    vkGetPhysicalDeviceProperties(gpus[i], &p);
    fprintf(stderr, "card %u: %s, %s\n", i, p.deviceName, p.deviceType == VK_PHYSICAL_DEVICE_TYPE_DISCRETE_GPU ? "discrete" : p.deviceType == VK_PHYSICAL_DEVICE_TYPE_INTEGRATED_GPU ? "integrated" : "other");
  }
  /* The second, then the first: each takes the card over from the other. */
  for (uint32_t i = n; i-- > 0;) {
    VkDevice device;
    float priority = 1;
    VkDeviceQueueCreateInfo queue = { .sType = VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO, .queueCount = 1, .pQueuePriorities = &priority };
    VkDeviceCreateInfo info = { .sType = VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO, .queueCreateInfoCount = 1, .pQueueCreateInfos = &queue };
    if (vkCreateDevice(gpus[i], &info, 0, &device)) return 3;
    fprintf(stderr, "device on card %u\n", i);
    vkDestroyDevice(device, 0);
  }
  vkDestroyInstance(instance, 0);
  return 0;
}
