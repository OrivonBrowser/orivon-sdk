/* Every format, type, usage and flag vkGetPhysicalDeviceImageFormatProperties says can be: made with all its
 * levels and layers, filled by a copy, and seen to leave the device alive. */
#include "vkq.h"
#include "names.h"

static int made(const char *name, VkFormat f, VkImageType type, VkImageUsageFlags usage, VkImageCreateFlags flags, const VkImageFormatProperties *p) {
  unsigned w = 8, h = type == VK_IMAGE_TYPE_1D ? 1 : 8, d = type == VK_IMAGE_TYPE_3D ? 4 : 1;
  uint32_t layers = flags & VK_IMAGE_CREATE_CUBE_COMPATIBLE_BIT ? 6 : type == VK_IMAGE_TYPE_3D ? 1 : 2, mips = p->maxMipLevels < 4 ? p->maxMipLevels : 4;
  VkImageCreateInfo i = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .flags = flags, .imageType = type, .format = f, .extent = { w, h, d },
    .mipLevels = mips, .arrayLayers = layers, .samples = 1, .usage = usage | VK_IMAGE_USAGE_TRANSFER_DST_BIT };
  VkImage image;
  if (vkCreateImage(dev, &i, 0, &image)) return 0;
  VkMemoryRequirements q;
  vkGetImageMemoryRequirements(dev, image, &q);
  VkMemoryAllocateInfo a = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = q.size, .memoryTypeIndex = type_of(q.memoryTypeBits, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT) };
  VkDeviceMemory m;
  if (vkAllocateMemory(dev, &a, 0, &m) || vkBindImageMemory(dev, image, m, 0)) return 0;
  int depth = f >= VK_FORMAT_D16_UNORM && f <= VK_FORMAT_D32_SFLOAT_S8_UINT;
  Buf from = buffer(8 * 8 * 4 * 16, VK_BUFFER_USAGE_TRANSFER_SRC_BIT);
  VkCommandBuffer c = begin();
  VkImageAspectFlags aspect = !depth ? VK_IMAGE_ASPECT_COLOR_BIT : f == VK_FORMAT_S8_UINT ? VK_IMAGE_ASPECT_STENCIL_BIT : VK_IMAGE_ASPECT_DEPTH_BIT;
  for (uint32_t level = 0; level < mips; level++) {
    VkBufferImageCopy r = { .imageSubresource = { aspect, level, 0, 1 }, .imageExtent = { w >> level ? w >> level : 1, h >> level ? h >> level : 1, d >> level ? d >> level : 1 } };
    vkCmdCopyBufferToImage(c, from.b, image, VK_IMAGE_LAYOUT_GENERAL, 1, &r);
  }
  int alive = run(c) == VK_SUCCESS;
  if (!alive) return 0;
  unbuffer(&from);
  vkDestroyImage(dev, image, 0);
  vkFreeMemory(dev, m, 0);
  (void)name;
  return 1;
}

/* vkCmdClearColorImage reaches every slice of a 3D image. */
static void clear_3d(void) {
  VkImageCreateInfo i = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType = VK_IMAGE_TYPE_3D, .format = VK_FORMAT_R8G8B8A8_UNORM, .extent = { 4, 4, 3 },
    .mipLevels = 1, .arrayLayers = 1, .samples = 1, .usage = VK_IMAGE_USAGE_TRANSFER_SRC_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT };
  VkImage image;
  OK(vkCreateImage(dev, &i, 0, &image));
  VkMemoryRequirements q;
  vkGetImageMemoryRequirements(dev, image, &q);
  VkMemoryAllocateInfo a = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = q.size, .memoryTypeIndex = type_of(q.memoryTypeBits, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT) };
  VkDeviceMemory m;
  OK(vkAllocateMemory(dev, &a, 0, &m));
  OK(vkBindImageMemory(dev, image, m, 0));
  Buf into = buffer(4 * 4 * 3 * 4, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  VkCommandBuffer c = begin();
  barrier(c, image, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_GENERAL);
  VkClearColorValue col = { .float32 = { 1, 0, 1, 1 } };
  VkImageSubresourceRange all = { 1, 0, 1, 0, 1 };
  vkCmdClearColorImage(c, image, VK_IMAGE_LAYOUT_GENERAL, &col, 1, &all);
  VkBufferImageCopy r = { .imageSubresource = { 1, 0, 0, 1 }, .imageExtent = { 4, 4, 3 } };
  vkCmdCopyImageToBuffer(c, image, VK_IMAGE_LAYOUT_GENERAL, into.b, 1, &r);
  VkResult res = run(c);
  const uint32_t *p = into.map;
  int wrong = 0;
  for (int k = 0; k < 48; k++) wrong += p[k] != 0xffff00ffu;
  check(!res && !wrong, "image.clear-3d", "%d of 48 texels not cleared", wrong);
  unbuffer(&into);
  vkDestroyImage(dev, image, 0);
  vkFreeMemory(dev, m, 0);
}

/* vkCmdClearColorImage writes images nothing can be drawn to as well: the expected words are the format's own
 * encoding of the colour (1, 0, 1, 1). */
static void clear_of(const char *id, VkImageType type, VkFormat f, unsigned bytes, uint64_t want) {
  VkImageCreateInfo i = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType = type, .format = f, .extent = { 8, type == VK_IMAGE_TYPE_1D ? 1 : 2, 1 },
    .mipLevels = 1, .arrayLayers = 1, .samples = 1, .usage = VK_IMAGE_USAGE_TRANSFER_SRC_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT };
  VkImage image;
  OK(vkCreateImage(dev, &i, 0, &image));
  VkMemoryRequirements q;
  vkGetImageMemoryRequirements(dev, image, &q);
  VkMemoryAllocateInfo a = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = q.size, .memoryTypeIndex = type_of(q.memoryTypeBits, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT) };
  VkDeviceMemory m;
  OK(vkAllocateMemory(dev, &a, 0, &m));
  OK(vkBindImageMemory(dev, image, m, 0));
  unsigned n = i.extent.height * 8 * bytes;
  Buf into = buffer(n, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  VkCommandBuffer c = begin();
  barrier(c, image, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_GENERAL);
  VkClearColorValue col = { .float32 = { 1, 0, 1, 1 } };
  VkImageSubresourceRange all = { 1, 0, 1, 0, 1 };
  vkCmdClearColorImage(c, image, VK_IMAGE_LAYOUT_GENERAL, &col, 1, &all);
  VkBufferImageCopy r = { .imageSubresource = { 1, 0, 0, 1 }, .imageExtent = i.extent };
  vkCmdCopyImageToBuffer(c, image, VK_IMAGE_LAYOUT_GENERAL, into.b, 1, &r);
  VkResult res = run(c);
  int wrong = 0;
  for (unsigned k = 0; k < n / bytes; k++) wrong += memcmp((uint8_t *)into.map + k * bytes, &want, bytes) != 0;
  uint64_t got = 0;
  memcpy(&got, into.map, bytes);
  check(!res && !wrong, id, "%d texels wrong, the first is %llx, wanted %llx", wrong, (unsigned long long)got, (unsigned long long)want);
  unbuffer(&into);
  vkDestroyImage(dev, image, 0);
  vkFreeMemory(dev, m, 0);
}

int main(void) {
  setup();
  printf("# %s\n", props.deviceName);
  static const VkImageUsageFlags uses[] = { VK_IMAGE_USAGE_SAMPLED_BIT, VK_IMAGE_USAGE_STORAGE_BIT, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT, VK_IMAGE_USAGE_DEPTH_STENCIL_ATTACHMENT_BIT, VK_IMAGE_USAGE_TRANSFER_SRC_BIT };
  static const VkImageCreateFlags fl[] = { 0, VK_IMAGE_CREATE_CUBE_COMPATIBLE_BIT, VK_IMAGE_CREATE_MUTABLE_FORMAT_BIT };
  int tried = 0, bad = 0;
  for (size_t k = 0; k < sizeof all_formats / sizeof *all_formats; k++) {
    VkFormat f = all_formats[k].format;
    int ok = 1;
    char why[200] = "";
    for (VkImageType type = VK_IMAGE_TYPE_1D; type <= VK_IMAGE_TYPE_3D; type++)
      for (size_t u = 0; u < sizeof uses / sizeof *uses; u++)
        for (size_t g = 0; g < 3; g++) {
          VkImageFormatProperties p;
          if ((fl[g] & VK_IMAGE_CREATE_CUBE_COMPATIBLE_BIT) && type != VK_IMAGE_TYPE_2D) continue;
          if (vkGetPhysicalDeviceImageFormatProperties(gpu, f, type, VK_IMAGE_TILING_OPTIMAL, uses[u], fl[g], &p)) continue;
          if ((uses[u] & (VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_DEPTH_STENCIL_ATTACHMENT_BIT)) && type == VK_IMAGE_TYPE_1D) continue;
          tried++;
          if (!made(all_formats[k].name, f, type, uses[u], fl[g], &p)) {
            bad++;
            ok = 0;
            snprintf(why + strlen(why), sizeof why - strlen(why), " type %d usage %x flags %x;", type, uses[u], fl[g]);
            setup(); /* the device was lost */
            if (bad > 40) break;
          }
        }
    char id[64];
    VkFormatProperties has;
    vkGetPhysicalDeviceFormatProperties(gpu, f, &has);
    if (!has.optimalTilingFeatures && !has.linearTilingFeatures && !has.bufferFeatures) {
      VkImageFormatProperties p;
      int refused = vkGetPhysicalDeviceImageFormatProperties(gpu, f, VK_IMAGE_TYPE_2D, VK_IMAGE_TILING_OPTIMAL, VK_IMAGE_USAGE_SAMPLED_BIT, 0, &p) == VK_ERROR_FORMAT_NOT_SUPPORTED;
      snprintf(id, sizeof id, "format.%s", all_formats[k].name);
      check(refused, id, "nothing is claimed and an image of it can be made");
    }
    snprintf(id, sizeof id, "image.%s", all_formats[k].name);
    if (!ok || all_formats[k].format == VK_FORMAT_R8G8B8A8_UNORM) check(ok, id, "%s", why);
  }
  clear_3d();
  clear_of("image.clear-1d", VK_IMAGE_TYPE_1D, VK_FORMAT_R8G8B8A8_UNORM, 4, 0xffff00ffull);
  clear_of("image.clear-snorm", VK_IMAGE_TYPE_2D, VK_FORMAT_R8G8B8A8_SNORM, 4, 0x7f7f007full);
  clear_of("image.clear-r11g11b10", VK_IMAGE_TYPE_2D, VK_FORMAT_B10G11R11_UFLOAT_PACK32, 4, 0x3c0u | (0x1e0ull << 22));
  clear_of("image.clear-rgb9e5", VK_IMAGE_TYPE_2D, VK_FORMAT_E5B9G9R9_UFLOAT_PACK32, 4, 256u | (256ull << 18) | (16ull << 27));
  check(!bad, "image.combinations", "%d of %d lost the device or were not made", bad, tried);
  return done();
}
