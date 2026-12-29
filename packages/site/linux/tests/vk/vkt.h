// What the test programs share. The same source runs on Linux against its Vulkan and, built with
// wasixcc, against gpu/vk. Text goes to stderr; each picture goes to stdout behind a header line.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <vulkan/vulkan.h>

#define CHECK(x) do { VkResult r_ = (x); if (r_) { fprintf(stderr, "%s:%d: %s = %d\n", __FILE__, __LINE__, #x, r_); exit(1); } } while (0)
#define COUNT(a) (uint32_t)(sizeof(a) / sizeof *(a))

static VkInstance instance;
static VkPhysicalDevice gpu;
static VkDevice device;
static VkQueue queue;
static VkCommandPool pool;
static VkPhysicalDeviceMemoryProperties memories;

static inline void vkt_open(const char *const *extensions, uint32_t n) {
  VkApplicationInfo app = { .sType = VK_STRUCTURE_TYPE_APPLICATION_INFO, .apiVersion = VK_API_VERSION_1_1 };
  VkInstanceCreateInfo ic = { .sType = VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO, .pApplicationInfo = &app };
  CHECK(vkCreateInstance(&ic, 0, &instance));
  uint32_t count = 1;
  vkEnumeratePhysicalDevices(instance, &count, &gpu);
  if (!count) { fprintf(stderr, "no physical device\n"); exit(0); }
  VkPhysicalDeviceProperties p;
  vkGetPhysicalDeviceProperties(gpu, &p);
  fprintf(stderr, "device: %s, api %u.%u\n", p.deviceName, VK_API_VERSION_MAJOR(p.apiVersion), VK_API_VERSION_MINOR(p.apiVersion));
  vkGetPhysicalDeviceMemoryProperties(gpu, &memories);
  float one = 1;
  VkDeviceQueueCreateInfo qc = { .sType = VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO, .queueCount = 1, .pQueuePriorities = &one };
  VkPhysicalDeviceFeatures can, want = { 0 };
  vkGetPhysicalDeviceFeatures(gpu, &can);
  want.shaderClipDistance = can.shaderClipDistance;
  VkDeviceCreateInfo dc = { .sType = VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO, .queueCreateInfoCount = 1, .pQueueCreateInfos = &qc, .pEnabledFeatures = &want,
    .enabledExtensionCount = n, .ppEnabledExtensionNames = extensions };
  VkPhysicalDeviceDynamicRenderingFeatures dr = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_DYNAMIC_RENDERING_FEATURES, .dynamicRendering = 1 };
  for (uint32_t i = 0; i < n; i++) if (!strcmp(extensions[i], "VK_KHR_dynamic_rendering")) dc.pNext = &dr;
  CHECK(vkCreateDevice(gpu, &dc, 0, &device));
  vkGetDeviceQueue(device, 0, 0, &queue);
  VkCommandPoolCreateInfo pc = { .sType = VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO, .flags = VK_COMMAND_POOL_CREATE_RESET_COMMAND_BUFFER_BIT };
  CHECK(vkCreateCommandPool(device, &pc, 0, &pool));
}

static inline uint32_t vkt_type(uint32_t bits, VkMemoryPropertyFlags want) {
  for (uint32_t i = 0; i < memories.memoryTypeCount; i++)
    if ((bits & (1u << i)) && (memories.memoryTypes[i].propertyFlags & want) == want) return i;
  fprintf(stderr, "no memory type\n");
  exit(1);
}
#define HOST (VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT | VK_MEMORY_PROPERTY_HOST_COHERENT_BIT)

struct buffer { VkBuffer b; VkDeviceMemory m; void *map; };
static inline struct buffer vkt_buffer(VkDeviceSize size, VkBufferUsageFlags usage, VkMemoryPropertyFlags want, const void *data) {
  struct buffer out = { 0 };
  VkBufferCreateInfo bc = { .sType = VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO, .size = size, .usage = usage };
  CHECK(vkCreateBuffer(device, &bc, 0, &out.b));
  VkMemoryRequirements r;
  vkGetBufferMemoryRequirements(device, out.b, &r);
  VkMemoryAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = r.size, .memoryTypeIndex = vkt_type(r.memoryTypeBits, want) };
  CHECK(vkAllocateMemory(device, &ai, 0, &out.m));
  CHECK(vkBindBufferMemory(device, out.b, out.m, 0));
  if (want & VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT) {
    CHECK(vkMapMemory(device, out.m, 0, VK_WHOLE_SIZE, 0, &out.map));
    if (data) memcpy(out.map, data, size);
  }
  return out;
}

struct image { VkImage i; VkImageView v; VkFormat format; };
static inline struct image vkt_image(VkFormat format, uint32_t w, uint32_t h, uint32_t mips, VkImageUsageFlags usage, VkImageAspectFlags aspect) {
  struct image out = { .format = format };
  VkImageCreateInfo ic = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType = VK_IMAGE_TYPE_2D, .format = format, .extent = { w, h, 1 },
    .mipLevels = mips, .arrayLayers = 1, .samples = 1, .tiling = VK_IMAGE_TILING_OPTIMAL, .usage = usage };
  CHECK(vkCreateImage(device, &ic, 0, &out.i));
  VkMemoryRequirements r;
  vkGetImageMemoryRequirements(device, out.i, &r);
  VkDeviceMemory m;
  VkMemoryAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = r.size, .memoryTypeIndex = vkt_type(r.memoryTypeBits, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT) };
  CHECK(vkAllocateMemory(device, &ai, 0, &m));
  CHECK(vkBindImageMemory(device, out.i, m, 0));
  VkImageViewCreateInfo vc = { .sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO, .image = out.i, .viewType = VK_IMAGE_VIEW_TYPE_2D, .format = format,
    .subresourceRange = { aspect, 0, mips, 0, 1 } };
  CHECK(vkCreateImageView(device, &vc, 0, &out.v));
  return out;
}

static inline VkShaderModule vkt_shader(const uint32_t *code, size_t bytes) {
  VkShaderModuleCreateInfo c = { .sType = VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO, .codeSize = bytes, .pCode = code };
  VkShaderModule m;
  CHECK(vkCreateShaderModule(device, &c, 0, &m));
  return m;
}

static inline VkCommandBuffer vkt_begin(void) {
  VkCommandBuffer c;
  VkCommandBufferAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO, .commandPool = pool, .commandBufferCount = 1 };
  CHECK(vkAllocateCommandBuffers(device, &ai, &c));
  VkCommandBufferBeginInfo bi = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO };
  CHECK(vkBeginCommandBuffer(c, &bi));
  return c;
}
static inline void vkt_run(VkCommandBuffer c) {
  CHECK(vkEndCommandBuffer(c));
  VkFence f;
  VkFenceCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FENCE_CREATE_INFO };
  CHECK(vkCreateFence(device, &fc, 0, &f));
  VkSubmitInfo si = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &c };
  CHECK(vkQueueSubmit(queue, 1, &si, f));
  CHECK(vkWaitForFences(device, 1, &f, VK_TRUE, 10000000000ull));
  vkDestroyFence(device, f, 0);
  vkFreeCommandBuffers(device, pool, 1, &c);
}

static inline void vkt_layout(VkCommandBuffer c, VkImage i, VkImageAspectFlags aspect, VkImageLayout from, VkImageLayout to) {
  VkImageMemoryBarrier b = { .sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER, .srcAccessMask = VK_ACCESS_MEMORY_WRITE_BIT,
    .dstAccessMask = VK_ACCESS_MEMORY_READ_BIT | VK_ACCESS_MEMORY_WRITE_BIT, .oldLayout = from, .newLayout = to,
    .srcQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED, .dstQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED, .image = i,
    .subresourceRange = { aspect, 0, VK_REMAINING_MIP_LEVELS, 0, 1 } };
  vkCmdPipelineBarrier(c, VK_PIPELINE_STAGE_ALL_COMMANDS_BIT, VK_PIPELINE_STAGE_ALL_COMMANDS_BIT, 0, 0, 0, 0, 0, 1, &b);
}

/* Reads a 4-byte-per-pixel colour image, in TRANSFER_SRC layout, and writes it out. */
static inline void vkt_picture(const char *name, VkImage image, uint32_t w, uint32_t h) {
  struct buffer out = vkt_buffer(w * h * 4, VK_BUFFER_USAGE_TRANSFER_DST_BIT, HOST, 0);
  VkCommandBuffer c = vkt_begin();
  VkBufferImageCopy region = { .imageSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, .imageExtent = { w, h, 1 } };
  vkCmdCopyImageToBuffer(c, image, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL, out.b, 1, &region);
  vkt_run(c);
  printf("IMAGE %s %u %u\n", name, w, h);
  fwrite(out.map, 4, (size_t)w * h, stdout);
  fflush(stdout);
  vkDestroyBuffer(device, out.b, 0);
  vkFreeMemory(device, out.m, 0);
}
