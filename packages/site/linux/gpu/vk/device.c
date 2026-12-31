/* The device, its one queue, and memory, buffers, images, views and samplers. WebGPU has no memory objects:
 * a buffer or an image is one of the card's, and host-visible memory is a block of the program's own that is
 * sent, or written back, around the submits that use it. */
#include <stdio.h>
#include "ovk.h"

#define NEW(type, out) struct type *self = calloc(1, sizeof *self); if (!self) return VK_ERROR_OUT_OF_HOST_MEMORY
#define DESTROY_ID(type, handle) do { struct type *o = OVK_OBJECT(type, handle); if (o) { uint32_t w = o->id; ovk_send(OP_DESTROY, &w, 1); free(o); } } while (0)

OVK VkResult VKAPI_CALL vkCreateDevice(VkPhysicalDevice gpu, const VkDeviceCreateInfo *info, const VkAllocationCallbacks *a, VkDevice *out) {
  (void)a;
  uint32_t n, have = 0;
  vkEnumerateDeviceExtensionProperties(gpu, 0, &n, 0);
  VkExtensionProperties ext[8];
  n = 8;
  vkEnumerateDeviceExtensionProperties(gpu, 0, &n, ext);
  for (uint32_t i = 0; i < info->enabledExtensionCount; i++) {
    for (have = 0; have < n && strcmp(info->ppEnabledExtensionNames[i], ext[have].extensionName); have++) {}
    if (have == n) { fprintf(stderr, "orivon vulkan: not offered: %s (this is Vulkan 1.1 over WebGPU)\n", info->ppEnabledExtensionNames[i]); return VK_ERROR_EXTENSION_NOT_PRESENT; }
  }
  if (!ovk_features_offered(gpu, info)) return VK_ERROR_FEATURE_NOT_PRESENT;
  NEW(VkDevice_T, out);
  self->magic = self->queue.magic = OVK_MAGIC;
  self->queue.device = self;
  self->id = ovk_new_id();
  self->gpu = gpu;
  for (uint32_t i = 0; i < info->enabledExtensionCount; i++) {
    self->swapchain |= !strcmp(info->ppEnabledExtensionNames[i], VK_KHR_SWAPCHAIN_EXTENSION_NAME);
    self->maintenance1 |= !strcmp(info->ppEnabledExtensionNames[i], VK_KHR_MAINTENANCE_1_EXTENSION_NAME);
  }
  uint32_t status[1] = { 1 }, words[2] = { self->id, gpu->index };
  if (ovk_call(OP_DEVICE, words, 2, status, sizeof status) != VK_SUCCESS || status[0]) {
    free(self);
    return VK_ERROR_INITIALIZATION_FAILED;
  }
  /* The limits this file holds a program to are those of the card it made its device on. */
  if (gpu->hello && gpu->hello->devices > 1) ovk_hello = *gpu->hello;
  *out = self;
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroyDevice(VkDevice device, const VkAllocationCallbacks *a) {
  (void)a;
  if (!device) return;
  uint32_t w = device->id;
  ovk_wait(device->serial, 1000000000ull);
  ovk_send(OP_DESTROY, &w, 1);
  ovk_flush();
  free(device);
}
OVK void VKAPI_CALL vkGetDeviceQueue(VkDevice device, uint32_t family, uint32_t index, VkQueue *out) {
  (void)family; (void)index;
  *out = &device->queue;
}
OVK void VKAPI_CALL vkGetDeviceQueue2(VkDevice device, const VkDeviceQueueInfo2 *info, VkQueue *out) {
  vkGetDeviceQueue(device, info->queueFamilyIndex, info->queueIndex, out);
}

OVK VkResult VKAPI_CALL vkAllocateMemory(VkDevice device, const VkMemoryAllocateInfo *info, const VkAllocationCallbacks *a, VkDeviceMemory *out) {
  (void)device; (void)a;
  if (info->allocationSize > (1u << 30)) return VK_ERROR_OUT_OF_DEVICE_MEMORY;
  NEW(ovk_memory, out);
  self->size = info->allocationSize;
  self->type = info->memoryTypeIndex;
  *out = OVK_HANDLE(VkDeviceMemory, self);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkFreeMemory(VkDevice device, VkDeviceMemory memory, const VkAllocationCallbacks *a) {
  (void)device; (void)a;
  struct ovk_memory *m = OVK_OBJECT(ovk_memory, memory);
  if (!m) return;
  ovk_unbound(m);
  free(m->map);
  free(m);
}
OVK VkResult VKAPI_CALL vkMapMemory(VkDevice device, VkDeviceMemory memory, VkDeviceSize offset, VkDeviceSize size, VkMemoryMapFlags flags, void **out) {
  (void)device; (void)size; (void)flags;
  struct ovk_memory *m = OVK_OBJECT(ovk_memory, memory);
  if (m->type != 1) return VK_ERROR_MEMORY_MAP_FAILED;
  if (!m->map) {
    if (posix_memalign((void **)&m->map, 64, (size_t)m->size)) return VK_ERROR_MEMORY_MAP_FAILED;
    memset(m->map, 0, (size_t)m->size);
  }
  m->mapped = 1;
  *out = m->map + offset;
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkUnmapMemory(VkDevice device, VkDeviceMemory memory) { (void)device; (void)memory; }
OVK VkResult VKAPI_CALL vkFlushMappedMemoryRanges(VkDevice d, uint32_t n, const VkMappedMemoryRange *r) { (void)d; (void)n; (void)r; return VK_SUCCESS; }
OVK VkResult VKAPI_CALL vkInvalidateMappedMemoryRanges(VkDevice d, uint32_t n, const VkMappedMemoryRange *r) { (void)d; (void)n; (void)r; return VK_SUCCESS; }
OVK void VKAPI_CALL vkGetDeviceMemoryCommitment(VkDevice d, VkDeviceMemory m, VkDeviceSize *bytes) { (void)d; (void)m; *bytes = 0; }

/* What the buffers and images hold on the card. The display ends the connection of a program that makes more than
 * 2 GiB (shaders and texel views among it), where a driver says it has no more: so it is said here, before. */
#define CARD_BYTES (((uint64_t)1 << 31) - (128u << 20))
static uint64_t card_bytes;
static int card_take(uint64_t bytes) {
  if (bytes <= CARD_BYTES && __atomic_add_fetch(&card_bytes, bytes, __ATOMIC_RELAXED) <= CARD_BYTES) return 1;
  if (bytes <= CARD_BYTES) __atomic_sub_fetch(&card_bytes, bytes, __ATOMIC_RELAXED);
  return 0;
}
static void card_give(uint64_t bytes) { __atomic_sub_fetch(&card_bytes, bytes, __ATOMIC_RELAXED); }

static uint64_t image_bytes(const struct ovk_image *i) {
  uint32_t bytes = ovk_format_bytes(i->info.format);
  /* A compressed format's bytes are those of a block of 4 by 4. */
  uint32_t block = i->info.format >= VK_FORMAT_BC1_RGB_UNORM_BLOCK && i->info.format <= VK_FORMAT_BC7_SRGB_BLOCK ? 4 : 1;
  uint64_t size = (uint64_t)((i->info.extent.width + block - 1) / block) * ((i->info.extent.height + block - 1) / block)
                  * i->info.extent.depth * i->info.arrayLayers * i->info.samples * (bytes ? bytes : 4);
  if (i->info.mipLevels > 1) size += size / 2;
  return size;
}

/* ---- buffers ---- */
OVK VkResult VKAPI_CALL vkCreateBuffer(VkDevice device, const VkBufferCreateInfo *info, const VkAllocationCallbacks *a, VkBuffer *out) {
  (void)a;
  if (info->size > (VkDeviceSize)ovk_hello.max_buffer_mib << 20) return VK_ERROR_OUT_OF_DEVICE_MEMORY;
  NEW(ovk_buffer, out);
  if (!card_take(info->size)) { free(self); return VK_ERROR_OUT_OF_DEVICE_MEMORY; }
  self->id = ovk_new_id();
  self->size = info->size;
  self->usage = info->usage;
  uint32_t w[4] = { self->id, 0, 0, info->usage };
  ovk_u64(w + 1, info->size);
  ovk_send(OP_BUFFER, w, 4);
  *out = OVK_HANDLE(VkBuffer, self);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroyBuffer(VkDevice device, VkBuffer buffer, const VkAllocationCallbacks *a) {
  (void)a; (void)device;
  struct ovk_buffer *b = OVK_OBJECT(ovk_buffer, buffer);
  if (!b) return;
  ovk_unbound(b);
  ovk_send(OP_DESTROY, &b->id, 1);
  card_give(b->size);
  ovk_buffer_free(b);
}
OVK void VKAPI_CALL vkGetBufferMemoryRequirements(VkDevice device, VkBuffer buffer, VkMemoryRequirements *r) {
  (void)device;
  struct ovk_buffer *b = OVK_OBJECT(ovk_buffer, buffer);
  r->size = (b->size + 255) & ~(VkDeviceSize)255;
  r->alignment = 256;
  r->memoryTypeBits = 3;
}
static void memory_requirements2(VkMemoryRequirements2 *r) {
  for (VkBaseOutStructure *s = r->pNext; s; s = s->pNext)
    if (s->sType == VK_STRUCTURE_TYPE_MEMORY_DEDICATED_REQUIREMENTS) {
      ((VkMemoryDedicatedRequirements *)s)->prefersDedicatedAllocation = 0;
      ((VkMemoryDedicatedRequirements *)s)->requiresDedicatedAllocation = 0;
    }
}
OVK void VKAPI_CALL vkGetBufferMemoryRequirements2(VkDevice d, const VkBufferMemoryRequirementsInfo2 *i, VkMemoryRequirements2 *r) {
  vkGetBufferMemoryRequirements(d, i->buffer, &r->memoryRequirements);
  memory_requirements2(r);
}
OVK VkResult VKAPI_CALL vkBindBufferMemory(VkDevice device, VkBuffer buffer, VkDeviceMemory memory, VkDeviceSize offset) {
  struct ovk_buffer *b = OVK_OBJECT(ovk_buffer, buffer);
  struct ovk_memory *m = OVK_OBJECT(ovk_memory, memory);
  (void)device;
  if (offset + b->size > m->size) return VK_ERROR_OUT_OF_DEVICE_MEMORY;
  b->memory = m;
  b->offset = offset;
  ovk_bound(b, m, offset, b->size);
  return VK_SUCCESS;
}
OVK VkResult VKAPI_CALL vkBindBufferMemory2(VkDevice d, uint32_t n, const VkBindBufferMemoryInfo *i) {
  for (uint32_t k = 0; k < n; k++) {
    VkResult r = vkBindBufferMemory(d, i[k].buffer, i[k].memory, i[k].memoryOffset);
    if (r) return r;
  }
  return VK_SUCCESS;
}

/* ---- images ---- */
OVK VkResult VKAPI_CALL vkCreateImage(VkDevice device, const VkImageCreateInfo *info, const VkAllocationCallbacks *a, VkImage *out) {
  (void)a;
  VkImageFormatProperties p;
  if (vkGetPhysicalDeviceImageFormatProperties(device->gpu, info->format, info->imageType, info->tiling, info->usage, info->flags, &p)
      || !(p.sampleCounts & info->samples)) return VK_ERROR_FORMAT_NOT_SUPPORTED;
  NEW(ovk_image, out);
  self->id = ovk_new_id();
  self->info = *info;
  self->info.pNext = 0;
  if (!card_take(image_bytes(self))) { free(self); return VK_ERROR_OUT_OF_DEVICE_MEMORY; }
  if (info->tiling == VK_IMAGE_TILING_LINEAR) self->pitch = (info->extent.width * ovk_format_bytes(info->format) + 255) & ~255u;
  uint32_t w[11] = { self->id, info->imageType, info->format, info->extent.width, info->extent.height, info->extent.depth,
                     info->mipLevels, info->arrayLayers, info->samples, info->usage, info->flags };
  ovk_send(OP_IMAGE, w, 11);
  *out = OVK_HANDLE(VkImage, self);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroyImage(VkDevice d, VkImage image, const VkAllocationCallbacks *a) {
  (void)d; (void)a;
  struct ovk_image *i = OVK_OBJECT(ovk_image, image);
  if (i) { card_give(image_bytes(i)); ovk_unbound(i); ovk_linear_free(i); }
  DESTROY_ID(ovk_image, image);
}
OVK void VKAPI_CALL vkGetImageMemoryRequirements(VkDevice device, VkImage image, VkMemoryRequirements *r) {
  (void)device;
  struct ovk_image *i = OVK_OBJECT(ovk_image, image);
  uint64_t size = i->pitch ? (uint64_t)i->pitch * i->info.extent.height : image_bytes(i);
  r->size = (size + 255) & ~(uint64_t)255;
  r->alignment = 256;
  r->memoryTypeBits = i->pitch ? 3 : 1;
}
OVK void VKAPI_CALL vkGetImageMemoryRequirements2(VkDevice d, const VkImageMemoryRequirementsInfo2 *i, VkMemoryRequirements2 *r) {
  vkGetImageMemoryRequirements(d, i->image, &r->memoryRequirements);
  memory_requirements2(r);
}
OVK VkResult VKAPI_CALL vkBindImageMemory(VkDevice d, VkImage i, VkDeviceMemory m, VkDeviceSize o) {
  VkMemoryRequirements need;
  vkGetImageMemoryRequirements(d, i, &need);
  ovk_bound(OVK_OBJECT(ovk_image, i), OVK_OBJECT(ovk_memory, m), o, need.size);
  ovk_linear_bind(OVK_OBJECT(ovk_image, i), OVK_OBJECT(ovk_memory, m), o);
  return VK_SUCCESS;
}
OVK VkResult VKAPI_CALL vkBindImageMemory2(VkDevice d, uint32_t n, const VkBindImageMemoryInfo *i) {
  for (uint32_t k = 0; k < n; k++) vkBindImageMemory(d, i[k].image, i[k].memory, i[k].memoryOffset);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkGetImageSubresourceLayout(VkDevice d, VkImage i, const VkImageSubresource *s, VkSubresourceLayout *l) {
  (void)d; (void)s;
  const struct ovk_image *image = OVK_OBJECT(ovk_image, i);
  memset(l, 0, sizeof *l);
  l->rowPitch = image->pitch;
  l->size = l->arrayPitch = l->depthPitch = (VkDeviceSize)image->pitch * image->info.extent.height;
}
OVK void VKAPI_CALL vkGetImageSparseMemoryRequirements(VkDevice d, VkImage i, uint32_t *n, VkSparseImageMemoryRequirements *r) { (void)d; (void)i; (void)r; *n = 0; }
OVK void VKAPI_CALL vkGetImageSparseMemoryRequirements2(VkDevice d, const VkImageSparseMemoryRequirementsInfo2 *i, uint32_t *n, VkSparseImageMemoryRequirements2 *r) { (void)d; (void)i; (void)r; *n = 0; }
OVK VkResult VKAPI_CALL vkQueueBindSparse(VkQueue q, uint32_t n, const VkBindSparseInfo *i, VkFence f) { (void)q; (void)n; (void)i; (void)f; OVK_UNSUPPORTED("sparse memory"); return VK_ERROR_FEATURE_NOT_PRESENT; }

OVK VkResult VKAPI_CALL vkCreateImageView(VkDevice device, const VkImageViewCreateInfo *info, const VkAllocationCallbacks *a, VkImageView *out) {
  (void)device; (void)a;
  NEW(ovk_view, out);
  self->id = ovk_new_id();
  self->image = OVK_OBJECT(ovk_image, info->image);
  self->format = info->format;
  self->range = info->subresourceRange;
  VkImageSubresourceRange *r = &self->range;
  if (r->levelCount == VK_REMAINING_MIP_LEVELS) r->levelCount = self->image->info.mipLevels - r->baseMipLevel;
  if (r->layerCount == VK_REMAINING_ARRAY_LAYERS) r->layerCount = self->image->info.arrayLayers - r->baseArrayLayer;
  /* Four 3-bit sources, red first: 0 to 3 the channels, 4 zero, 5 one. */
  VkComponentSwizzle from[4] = { info->components.r, info->components.g, info->components.b, info->components.a };
  uint32_t swizzle = 0;
  for (int k = 0; k < 4; k++) {
    uint32_t s = from[k] == VK_COMPONENT_SWIZZLE_IDENTITY ? (uint32_t)k : from[k] == VK_COMPONENT_SWIZZLE_ZERO ? 4
               : from[k] == VK_COMPONENT_SWIZZLE_ONE ? 5 : (uint32_t)(from[k] - VK_COMPONENT_SWIZZLE_R);
    swizzle |= s << (3 * k);
  }
  /* BC1 without alpha is read through the format with it: what would come from alpha comes as one. */
  if (info->format == VK_FORMAT_BC1_RGB_UNORM_BLOCK || info->format == VK_FORMAT_BC1_RGB_SRGB_BLOCK)
    for (int k = 0; k < 4; k++)
      if ((swizzle >> (3 * k) & 7) == 3) swizzle = (swizzle & ~(7u << (3 * k))) | 5u << (3 * k);
  uint32_t w[10] = { self->id, self->image->id, info->viewType, info->format, r->aspectMask, r->baseMipLevel, r->levelCount,
                     r->baseArrayLayer, r->layerCount, swizzle };
  ovk_send(OP_VIEW, w, 10);
  *out = OVK_HANDLE(VkImageView, self);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroyImageView(VkDevice d, VkImageView view, const VkAllocationCallbacks *a) { (void)d; (void)a; DESTROY_ID(ovk_view, view); }

static uint32_t bits(float f) { uint32_t u; memcpy(&u, &f, 4); return u; }
OVK VkResult VKAPI_CALL vkCreateSampler(VkDevice device, const VkSamplerCreateInfo *i, const VkAllocationCallbacks *a, VkSampler *out) {
  (void)device; (void)a;
  if (i->addressModeU == VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_BORDER || i->addressModeV == VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_BORDER
      || i->addressModeW == VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_BORDER)
    OVK_UNSUPPORTED("CLAMP_TO_BORDER: the edge texel is read where the border colour would be");
  if (i->addressModeU == VK_SAMPLER_ADDRESS_MODE_MIRROR_CLAMP_TO_EDGE || i->addressModeV == VK_SAMPLER_ADDRESS_MODE_MIRROR_CLAMP_TO_EDGE
      || i->addressModeW == VK_SAMPLER_ADDRESS_MODE_MIRROR_CLAMP_TO_EDGE)
    OVK_UNSUPPORTED("MIRROR_CLAMP_TO_EDGE (VK_KHR_sampler_mirror_clamp_to_edge, which is not offered): the edge texel is read past 0");
  if (i->mipLodBias != 0) OVK_UNSUPPORTED("mipLodBias");
  NEW(ovk_object, out);
  self->id = ovk_new_id();
  /* WebGPU has no sampler by texels. Programs make one for texelFetch, which reads through none (ncnn does at its
   * start), so it is made; a draw that samples through it is left out by the display. */
  uint32_t w[13] = { self->id, i->magFilter, i->minFilter, i->mipmapMode, i->addressModeU, i->addressModeV, i->addressModeW,
                     i->compareEnable, i->compareOp, bits(i->minLod),
                     bits(i->maxLod > 32 ? 32 : i->maxLod), i->anisotropyEnable ? (uint32_t)i->maxAnisotropy : 1, i->unnormalizedCoordinates };
  ovk_send(OP_SAMPLER, w, 13);
  *out = OVK_HANDLE(VkSampler, self);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroySampler(VkDevice d, VkSampler s, const VkAllocationCallbacks *a) { (void)d; (void)a; DESTROY_ID(ovk_object, s); }

/* ---- shaders ---- */
OVK VkResult VKAPI_CALL vkCreateShaderModule(VkDevice device, const VkShaderModuleCreateInfo *i, const VkAllocationCallbacks *a, VkShaderModule *out) {
  (void)device; (void)a;
  /* Of no code (SDL_CreateGPUShader with an empty description): the program's fault, and an error it can go on after. */
  if (!i->pCode || i->codeSize < 4) {
    OVK_UNSUPPORTED("a shader module of no code");
    *out = VK_NULL_HANDLE;
    return VK_ERROR_INITIALIZATION_FAILED;
  }
  NEW(ovk_shader, out);
  self->id = ovk_new_id();
  uint32_t status[1] = { 1 }, w[3] = { self->id, ovk_addr(i->pCode), (uint32_t)(i->codeSize / 4) };
  if (ovk_call(OP_SHADER, w, 3, status, sizeof status) != VK_SUCCESS || status[0]) { free(self); return VK_ERROR_INITIALIZATION_FAILED; }
  *out = OVK_HANDLE(VkShaderModule, self);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroyShaderModule(VkDevice d, VkShaderModule s, const VkAllocationCallbacks *a) { (void)d; (void)a; DESTROY_ID(ovk_shader, s); }

/* ---- texel buffers: uniform ones only, which the display reads through a texture ---- */
OVK VkResult VKAPI_CALL vkCreateBufferView(VkDevice d, const VkBufferViewCreateInfo *i, const VkAllocationCallbacks *a, VkBufferView *out) {
  (void)d; (void)a;
  NEW(ovk_buffer_view, out);
  self->id = ovk_new_id();
  self->buffer = OVK_OBJECT(ovk_buffer, i->buffer);
  self->offset = i->offset;
  self->range = i->range == VK_WHOLE_SIZE ? self->buffer->size - i->offset : i->range;
  uint32_t w[7] = { self->id, self->buffer->id, i->format };
  ovk_u64(w + 3, self->offset);
  ovk_u64(w + 5, self->range);
  ovk_send(OP_BUFFER_VIEW, w, 7);
  *out = OVK_HANDLE(VkBufferView, self);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroyBufferView(VkDevice d, VkBufferView view, const VkAllocationCallbacks *a) { (void)d; (void)a; DESTROY_ID(ovk_buffer_view, view); }
