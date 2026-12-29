/* What every probe shares: a device with all the card says it has, one line a check, and small helpers. */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <vulkan/vulkan.h>

static int fails;
static void check(int good, const char *id, const char *fmt, ...) __attribute__((format(printf, 3, 4)));
#include <stdarg.h>
static void check(int good, const char *id, const char *fmt, ...) {
  va_list a;
  va_start(a, fmt);
  if (good) printf("ok %s\n", id);
  else { fails++; printf("not ok %s ", id); vprintf(fmt, a); printf("\n"); }
  va_end(a);
  fflush(stdout);
}
#define OK(x) do { VkResult r_ = (x); if (r_) { printf("not ok setup %s line %d: %d\n", #x, __LINE__, r_); fflush(stdout); exit(2); } } while (0)

static VkInstance instance;
static VkPhysicalDevice gpu;
static VkDevice dev;
static VkQueue queue;
static VkCommandPool pool;
static VkPhysicalDeviceProperties props;
static VkPhysicalDeviceFeatures feats;
static VkPhysicalDeviceMemoryProperties mem;

static void setup_with(uint32_t nie, const char *const *ie, uint32_t nde, const char *const *de) {
  VkApplicationInfo app = { .sType = VK_STRUCTURE_TYPE_APPLICATION_INFO, .apiVersion = VK_API_VERSION_1_1 };
  VkInstanceCreateInfo ci = { .sType = VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO, .pApplicationInfo = &app, .enabledExtensionCount = nie, .ppEnabledExtensionNames = ie };
  OK(vkCreateInstance(&ci, 0, &instance));
  uint32_t n = 1;
  VkResult r = vkEnumeratePhysicalDevices(instance, &n, &gpu);
  if ((r && r != VK_INCOMPLETE) || !n) { printf("not ok setup no physical device\n"); exit(2); }
  vkGetPhysicalDeviceProperties(gpu, &props);
  vkGetPhysicalDeviceFeatures(gpu, &feats);
  vkGetPhysicalDeviceMemoryProperties(gpu, &mem);
  float one = 1;
  VkDeviceQueueCreateInfo q = { .sType = VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO, .queueCount = 1, .pQueuePriorities = &one };
  VkDeviceCreateInfo d = { .sType = VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO, .queueCreateInfoCount = 1, .pQueueCreateInfos = &q, .pEnabledFeatures = &feats,
    .enabledExtensionCount = nde, .ppEnabledExtensionNames = de };
  OK(vkCreateDevice(gpu, &d, 0, &dev));
  vkGetDeviceQueue(dev, 0, 0, &queue);
  VkCommandPoolCreateInfo p = { .sType = VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO, .flags = VK_COMMAND_POOL_CREATE_RESET_COMMAND_BUFFER_BIT };
  OK(vkCreateCommandPool(dev, &p, 0, &pool));
}
static void setup(void) { setup_with(0, 0, 0, 0); }

static uint32_t type_of(uint32_t bits, VkMemoryPropertyFlags want) {
  for (uint32_t i = 0; i < mem.memoryTypeCount; i++)
    if ((bits & (1u << i)) && (mem.memoryTypes[i].propertyFlags & want) == want) return i;
  for (uint32_t i = 0; i < mem.memoryTypeCount; i++)
    if (bits & (1u << i)) return i;
  return 0;
}
typedef struct { VkBuffer b; VkDeviceMemory m; void *map; VkDeviceSize size; } Buf;
#define HOST (VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT | VK_MEMORY_PROPERTY_HOST_COHERENT_BIT)
static Buf buffer(VkDeviceSize size, VkBufferUsageFlags usage) {
  Buf b = { .size = size };
  VkBufferCreateInfo i = { .sType = VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO, .size = size, .usage = usage };
  OK(vkCreateBuffer(dev, &i, 0, &b.b));
  VkMemoryRequirements r;
  vkGetBufferMemoryRequirements(dev, b.b, &r);
  VkMemoryAllocateInfo a = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = r.size, .memoryTypeIndex = type_of(r.memoryTypeBits, HOST) };
  OK(vkAllocateMemory(dev, &a, 0, &b.m));
  OK(vkBindBufferMemory(dev, b.b, b.m, 0));
  OK(vkMapMemory(dev, b.m, 0, VK_WHOLE_SIZE, 0, &b.map));
  memset(b.map, 0, (size_t)size);
  return b;
}
static void unbuffer(Buf *b) { vkDestroyBuffer(dev, b->b, 0); vkFreeMemory(dev, b->m, 0); }

static VkCommandBuffer begin(void) {
  VkCommandBufferAllocateInfo a = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO, .commandPool = pool, .commandBufferCount = 1 };
  VkCommandBuffer c;
  OK(vkAllocateCommandBuffers(dev, &a, &c));
  VkCommandBufferBeginInfo b = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO };
  OK(vkBeginCommandBuffer(c, &b));
  return c;
}
/* Ends, submits and waits; the result of the wait, for where a lost device is expected. */
static VkResult run(VkCommandBuffer c) {
  OK(vkEndCommandBuffer(c));
  VkSubmitInfo s = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &c };
  VkResult r = vkQueueSubmit(queue, 1, &s, 0);
  if (!r) r = vkQueueWaitIdle(queue);
  vkFreeCommandBuffers(dev, pool, 1, &c);
  return r;
}
static void barrier(VkCommandBuffer c, VkImage i, VkImageAspectFlags aspect, VkImageLayout from, VkImageLayout to) {
  VkImageMemoryBarrier b = { .sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER, .srcAccessMask = VK_ACCESS_MEMORY_WRITE_BIT,
    .dstAccessMask = VK_ACCESS_MEMORY_READ_BIT | VK_ACCESS_MEMORY_WRITE_BIT, .oldLayout = from, .newLayout = to,
    .srcQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED, .dstQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED, .image = i,
    .subresourceRange = { aspect, 0, VK_REMAINING_MIP_LEVELS, 0, VK_REMAINING_ARRAY_LAYERS } };
  vkCmdPipelineBarrier(c, VK_PIPELINE_STAGE_ALL_COMMANDS_BIT, VK_PIPELINE_STAGE_ALL_COMMANDS_BIT, 0, 0, 0, 0, 0, 1, &b);
}
static int done(void) { printf("end %d failures\n", fails); return fails != 0; }
