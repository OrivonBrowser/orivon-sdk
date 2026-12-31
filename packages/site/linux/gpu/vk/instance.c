/* The instance and the one physical device: the browser's WebGPU adapter, and nothing when there is none. */
#include <stdio.h>
#include "ovk.h"

struct orivon_vk_hello ovk_hello;
static struct orivon_vk_hello cards[OVK_GPUS];
#define API VK_MAKE_API_VERSION(0, 1, 1, 0)
#define COUNT(a) (uint32_t)(sizeof(a) / sizeof *(a))

static VkResult enumerate(uint32_t *count, void *out, const void *from, uint32_t have, size_t each) {
  if (!out) { *count = have; return VK_SUCCESS; }
  uint32_t n = *count < have ? *count : have;
  memcpy(out, from, n * each);
  *count = n;
  return n < have ? VK_INCOMPLETE : VK_SUCCESS;
}

static const VkExtensionProperties instance_extensions[] = {
  { VK_KHR_SURFACE_EXTENSION_NAME, 25 }, { VK_KHR_WAYLAND_SURFACE_EXTENSION_NAME, 6 },
  { VK_KHR_GET_PHYSICAL_DEVICE_PROPERTIES_2_EXTENSION_NAME, 2 },
};
static const VkExtensionProperties device_extensions[] = {
  { VK_KHR_SWAPCHAIN_EXTENSION_NAME, 70 },
  { VK_KHR_MAINTENANCE_1_EXTENSION_NAME, 2 }, { "VK_KHR_portability_subset", 1 },
};

OVK VkResult VKAPI_CALL vkEnumerateInstanceVersion(uint32_t *version) { *version = API; return VK_SUCCESS; }
OVK VkResult VKAPI_CALL vkEnumerateInstanceExtensionProperties(const char *layer, uint32_t *count, VkExtensionProperties *out) {
  if (layer) { *count = 0; return VK_ERROR_LAYER_NOT_PRESENT; }
  return enumerate(count, out, instance_extensions, COUNT(instance_extensions), sizeof *out);
}
OVK VkResult VKAPI_CALL vkEnumerateInstanceLayerProperties(uint32_t *count, VkLayerProperties *out) {
  (void)out; *count = 0; return VK_SUCCESS;
}
OVK VkResult VKAPI_CALL vkEnumerateDeviceExtensionProperties(VkPhysicalDevice gpu, const char *layer, uint32_t *count, VkExtensionProperties *out) {
  (void)gpu;
  if (layer) { *count = 0; return VK_ERROR_LAYER_NOT_PRESENT; }
  return enumerate(count, out, device_extensions, COUNT(device_extensions), sizeof *out);
}
OVK VkResult VKAPI_CALL vkEnumerateDeviceLayerProperties(VkPhysicalDevice gpu, uint32_t *count, VkLayerProperties *out) {
  (void)gpu; (void)out; *count = 0; return VK_SUCCESS;
}

OVK VkResult VKAPI_CALL vkCreateInstance(const VkInstanceCreateInfo *info, const VkAllocationCallbacks *alloc, VkInstance *out) {
  (void)alloc;
  for (uint32_t i = 0; i < info->enabledExtensionCount; i++) {
    uint32_t j = 0;
    while (j < COUNT(instance_extensions) && strcmp(info->ppEnabledExtensionNames[i], instance_extensions[j].extensionName)) j++;
    if (j == COUNT(instance_extensions)) { fprintf(stderr, "orivon vulkan: not offered: %s (this is Vulkan 1.1 over WebGPU)\n", info->ppEnabledExtensionNames[i]); return VK_ERROR_EXTENSION_NOT_PRESENT; }
  }
  if (info->enabledLayerCount) return VK_ERROR_LAYER_NOT_PRESENT;
  // A 1.1 driver takes any version asked for. A program that goes on to need a later one must find why in the console.
  uint32_t asked = info->pApplicationInfo ? info->pApplicationInfo->apiVersion : 0;
  if (VK_API_VERSION_MINOR(asked) > 1 || VK_API_VERSION_MAJOR(asked) > 1)
    fprintf(stderr, "orivon vulkan: the program asks for Vulkan %u.%u; this is Vulkan 1.1 over WebGPU\n", VK_API_VERSION_MAJOR(asked), VK_API_VERSION_MINOR(asked));
  struct VkInstance_T *self = calloc(1, sizeof *self);
  if (!self) return VK_ERROR_OUT_OF_HOST_MEMORY;
  self->magic = OVK_MAGIC;
  for (uint32_t i = 0; i < OVK_GPUS; i++)
    self->gpus[i] = (struct VkPhysicalDevice_T){ OVK_MAGIC, self, i, &cards[i] };
  *out = self;
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroyInstance(VkInstance instance, const VkAllocationCallbacks *alloc) { (void)alloc; free(instance); }

static int card(uint32_t index) {
  uint32_t words[1] = { index };
  struct orivon_vk_hello *reply = &cards[index];
  if (ovk_call(OP_HELLO, words, 1, reply, sizeof *reply) != VK_SUCCESS || reply->status) return 0;
  reply->name[sizeof reply->name - 1] = 0;
  return 1;
}

/* How many physical devices there are: 0, 1 or 2. */
static uint32_t ask(void) {
  static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
  static int asked;
  static uint32_t count;
  pthread_mutex_lock(&lock);
  if (!asked) {
    asked = 1;
    if (!ovk_ring_open()) {
      if (card(0)) {
        ovk_hello = cards[0];
        count = cards[0].devices == 2 && card(1) ? 2 : 1;
      } else {
        ovk_log("no WebGPU adapter that works: the site has none, was not granted it, or none draws a frame");
      }
    }
  }
  uint32_t n = count;
  pthread_mutex_unlock(&lock);
  return n;
}

OVK VkResult VKAPI_CALL vkEnumeratePhysicalDevices(VkInstance instance, uint32_t *count, VkPhysicalDevice *out) {
  VkPhysicalDevice gpus[OVK_GPUS] = { &instance->gpus[0], &instance->gpus[1] };
  return enumerate(count, out, gpus, ask(), sizeof gpus[0]);
}
/* Each card is a group of its own. */
OVK VkResult VKAPI_CALL vkEnumeratePhysicalDeviceGroups(VkInstance instance, uint32_t *count, VkPhysicalDeviceGroupProperties *out) {
  uint32_t have = ask();
  if (!out) { *count = have; return VK_SUCCESS; }
  uint32_t n = *count < have ? *count : have;
  for (uint32_t i = 0; i < n; i++) {
    out[i].physicalDeviceCount = 1;
    out[i].physicalDevices[0] = &instance->gpus[i];
    out[i].subsetAllocation = 0;
  }
  *count = n;
  return n < have ? VK_INCOMPLETE : VK_SUCCESS;
}

static uint32_t least(uint32_t a, uint32_t b) { return a < b ? a : b; }

static void limits(const struct orivon_vk_hello *h, VkPhysicalDeviceLimits *l) {
  memset(l, 0, sizeof *l);
  l->maxImageDimension1D = l->maxImageDimension2D = l->maxImageDimensionCube = h->max_image_2d;
  l->maxImageDimension3D = h->max_image_3d;
  l->maxImageArrayLayers = h->max_layers;
  l->maxFramebufferWidth = l->maxFramebufferHeight = l->maxViewportDimensions[0] = l->maxViewportDimensions[1] = h->max_image_2d;
  l->maxFramebufferLayers = 1;
  l->viewportBoundsRange[0] = -2.0f * h->max_image_2d;
  l->viewportBoundsRange[1] = 2.0f * h->max_image_2d - 1;
  l->maxViewports = 1;
  l->maxUniformBufferRange = h->max_uniform_range;
  l->maxStorageBufferRange = h->max_storage_range;
  l->maxTexelBufferElements = least(4096 * h->max_image_2d, 1u << 26);
  l->maxPushConstantsSize = OVK_PUSH_BYTES;
  l->maxMemoryAllocationCount = 4096;
  l->maxSamplerAllocationCount = 4000;
  l->bufferImageGranularity = 1;
  l->maxBoundDescriptorSets = OVK_MAX_SETS;
  l->maxPerStageDescriptorSampledImages = l->maxDescriptorSetSampledImages = h->max_sampled;
  l->maxPerStageDescriptorSamplers = l->maxDescriptorSetSamplers = h->max_samplers;
  l->maxPerStageDescriptorStorageBuffers = l->maxDescriptorSetStorageBuffers = h->max_storage_buffers;
  l->maxPerStageDescriptorStorageImages = l->maxDescriptorSetStorageImages = h->max_storage_images;
  l->maxPerStageDescriptorUniformBuffers = l->maxDescriptorSetUniformBuffers = h->max_uniform_buffers;
  l->maxDescriptorSetUniformBuffersDynamic = least(h->max_uniform_buffers, 8);
  l->maxDescriptorSetStorageBuffersDynamic = least(h->max_storage_buffers, 4);
  l->maxPerStageResources = h->max_sampled + h->max_storage_buffers + h->max_uniform_buffers + h->max_storage_images;
  /* Read as textures at the fragment's place (naga): the least 1.1 allows. */
  l->maxPerStageDescriptorInputAttachments = l->maxDescriptorSetInputAttachments = 4;
  l->maxVertexInputAttributes = h->max_vertex_attributes;
  l->maxVertexInputBindings = least(h->max_vertex_buffers, OVK_MAX_VERTEX_BUFFERS);
  l->maxVertexInputAttributeOffset = h->max_vertex_stride - 1;
  l->maxVertexInputBindingStride = h->max_vertex_stride;
  l->maxVertexOutputComponents = l->maxFragmentInputComponents = h->max_inter_stage * 4;
  l->maxFragmentOutputAttachments = l->maxColorAttachments = least(h->max_color_attachments, 8);
  l->maxFragmentCombinedOutputResources = l->maxColorAttachments + h->max_storage_buffers;
  l->maxComputeSharedMemorySize = h->max_shared_memory;
  l->maxComputeWorkGroupCount[0] = l->maxComputeWorkGroupCount[1] = l->maxComputeWorkGroupCount[2] = h->max_workgroups;
  l->maxComputeWorkGroupInvocations = h->max_invocations;
  l->maxComputeWorkGroupSize[0] = h->max_size_x;
  l->maxComputeWorkGroupSize[1] = h->max_size_y;
  l->maxComputeWorkGroupSize[2] = h->max_size_z;
  l->subPixelPrecisionBits = l->subTexelPrecisionBits = l->mipmapPrecisionBits = l->subPixelInterpolationOffsetBits = 4;
  l->maxDrawIndexedIndexValue = 0xffffffffu;
  l->maxDrawIndirectCount = 1;
  l->maxSamplerLodBias = 0;
  l->maxSamplerAnisotropy = 16;
  l->minMemoryMapAlignment = 64;
  l->minTexelBufferOffsetAlignment = l->minUniformBufferOffsetAlignment = l->minStorageBufferOffsetAlignment = 256;
  l->minTexelOffset = -8;
  l->maxTexelOffset = 7;
  l->framebufferColorSampleCounts = l->framebufferDepthSampleCounts = l->framebufferStencilSampleCounts =
    l->framebufferNoAttachmentsSampleCounts = VK_SAMPLE_COUNT_1_BIT | VK_SAMPLE_COUNT_4_BIT;
  l->sampledImageColorSampleCounts = l->sampledImageIntegerSampleCounts = l->sampledImageDepthSampleCounts =
    l->sampledImageStencilSampleCounts = l->storageImageSampleCounts = VK_SAMPLE_COUNT_1_BIT;
  l->maxSampleMaskWords = 1;
  l->maxClipDistances = l->maxCombinedClipAndCullDistances = h->features & HELLO_CLIP_DISTANCES ? 8 : 0;
  l->discreteQueuePriorities = 2;
  l->pointSizeRange[0] = l->pointSizeRange[1] = l->lineWidthRange[0] = l->lineWidthRange[1] = 1;
  l->strictLines = 0;
  l->optimalBufferCopyOffsetAlignment = 4;
  l->optimalBufferCopyRowPitchAlignment = 256;
  l->nonCoherentAtomSize = 64;
}

OVK void VKAPI_CALL vkGetPhysicalDeviceProperties(VkPhysicalDevice gpu, VkPhysicalDeviceProperties *p) {
  const struct orivon_vk_hello *h = ovk_of(gpu);
  memset(p, 0, sizeof *p);
  p->apiVersion = API;
  p->driverVersion = 1;
  p->vendorID = VK_VENDOR_ID_MESA + 1; /* none of PCI's: there is no card to name */
  p->deviceID = gpu->index;
  p->deviceType = h->software ? VK_PHYSICAL_DEVICE_TYPE_CPU : h->discrete ? VK_PHYSICAL_DEVICE_TYPE_DISCRETE_GPU : VK_PHYSICAL_DEVICE_TYPE_INTEGRATED_GPU;
  snprintf(p->deviceName, sizeof p->deviceName, "Orivon WebGPU (%s)", h->name);
  memcpy(p->pipelineCacheUUID, "orivon-webgpu-01", VK_UUID_SIZE);
  limits(h, &p->limits);
}
OVK void VKAPI_CALL vkGetPhysicalDeviceFeatures(VkPhysicalDevice gpu, VkPhysicalDeviceFeatures *f) {
  const struct orivon_vk_hello *h = ovk_of(gpu);
  memset(f, 0, sizeof *f);
  f->robustBufferAccess = f->fullDrawIndexUint32 = f->imageCubeArray = f->independentBlend = 1;
  f->samplerAnisotropy = f->fragmentStoresAndAtomics = f->depthBiasClamp = 1;
  f->textureCompressionBC = !!(h->features & HELLO_BC);
  f->depthClamp = !!(h->features & HELLO_DEPTH_CLIP);
  f->drawIndirectFirstInstance = !!(h->features & HELLO_INDIRECT_FIRST_INSTANCE);
  f->shaderClipDistance = !!(h->features & HELLO_CLIP_DISTANCES);
}

/* The structures a pNext chain asks for. What is not listed stays as the caller left it. */
static void chain(const struct orivon_vk_hello *h, void *next) {
  for (VkBaseOutStructure *s = next; s; s = s->pNext) {
    switch ((int)s->sType) {
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_DRIVER_PROPERTIES: {
        VkPhysicalDeviceDriverProperties *d = (void *)s;
        d->driverID = (VkDriverId)0;
        strcpy(d->driverName, "orivon");
        strcpy(d->driverInfo, "Vulkan on WebGPU");
        memset(&d->conformanceVersion, 0, sizeof d->conformanceVersion);
        break;
      }
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_ID_PROPERTIES: {
        VkPhysicalDeviceIDProperties *d = (void *)s;
        memcpy(d->deviceUUID, "orivon-webgpu-01", VK_UUID_SIZE);
        memcpy(d->driverUUID, "orivon-webgpu-01", VK_UUID_SIZE);
        d->deviceNodeMask = 1; d->deviceLUIDValid = 0;
        break;
      }
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_MAINTENANCE_3_PROPERTIES: {
        VkPhysicalDeviceMaintenance3Properties *d = (void *)s;
        d->maxPerSetDescriptors = 1024; d->maxMemoryAllocationSize = 1u << 30;
        break;
      }
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_MULTIVIEW_PROPERTIES: {
        VkPhysicalDeviceMultiviewProperties *d = (void *)s;
        d->maxMultiviewViewCount = 0; d->maxMultiviewInstanceIndex = 0;
        break;
      }
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_POINT_CLIPPING_PROPERTIES:
        ((VkPhysicalDevicePointClippingProperties *)s)->pointClippingBehavior = VK_POINT_CLIPPING_BEHAVIOR_ALL_CLIP_PLANES;
        break;
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_PROTECTED_MEMORY_PROPERTIES:
        ((VkPhysicalDeviceProtectedMemoryProperties *)s)->protectedNoFault = 0;
        break;
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_SUBGROUP_PROPERTIES: {
        VkPhysicalDeviceSubgroupProperties *d = (void *)s;
        int has = !!(h->features & HELLO_SUBGROUPS);
        /* Of a card with several sizes the largest, as Linux's drivers say: a shader's own gl_SubgroupSize is the real one. */
        d->subgroupSize = has ? h->subgroup_size : 1;
        d->supportedStages = has ? VK_SHADER_STAGE_COMPUTE_BIT | VK_SHADER_STAGE_FRAGMENT_BIT : 0;
        /* All but the clustered ones, which WGSL has not. */
        d->supportedOperations = has ? VK_SUBGROUP_FEATURE_BASIC_BIT | VK_SUBGROUP_FEATURE_VOTE_BIT | VK_SUBGROUP_FEATURE_ARITHMETIC_BIT | VK_SUBGROUP_FEATURE_BALLOT_BIT |
          VK_SUBGROUP_FEATURE_SHUFFLE_BIT | VK_SUBGROUP_FEATURE_SHUFFLE_RELATIVE_BIT | VK_SUBGROUP_FEATURE_QUAD_BIT : 0;
        d->quadOperationsInAllStages = 0;
        break;
      }
      case 1000163000 /* portability subset features */: {
        VkBool32 *can = (VkBool32 *)((char *)s + sizeof *s);
        memset(can, 0, 15 * sizeof(VkBool32));
        can[3] = 1;  /* imageViewFormatSwizzle, in the shader */
        can[6] = 1;  /* mutableComparisonSamplers */
        can[13] = 1; /* triangleFans, through an index buffer */
        break;
      }
      case 1000163001 /* portability subset properties */:
        *(uint32_t *)((char *)s + sizeof *s) = 4;
        break;
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_16BIT_STORAGE_FEATURES:
        memset((char *)s + sizeof *s, 0, 4 * sizeof(VkBool32));
        break;
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_MULTIVIEW_FEATURES:
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_SAMPLER_YCBCR_CONVERSION_FEATURES:
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_SHADER_DRAW_PARAMETERS_FEATURES:
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_PROTECTED_MEMORY_FEATURES:
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_VARIABLE_POINTERS_FEATURES: {
        size_t n = s->sType == VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_MULTIVIEW_FEATURES ? 3 :
                   s->sType == VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_VARIABLE_POINTERS_FEATURES ? 2 : 1;
        memset((char *)s + sizeof *s, 0, n * sizeof(VkBool32));
        break;
      }
      default: break;
    }
  }
}
/* Whether all a device asks for is offered, by pEnabledFeatures or by a structure of the pNext chain. */
int ovk_features_offered(VkPhysicalDevice gpu, const VkDeviceCreateInfo *info) {
  VkPhysicalDeviceFeatures can;
  vkGetPhysicalDeviceFeatures(gpu, &can);
  const VkPhysicalDeviceFeatures *asked = info->pEnabledFeatures;
  for (const VkBaseInStructure *s = info->pNext; s; s = s->pNext) {
    size_t n = 0;
    switch ((int)s->sType) {
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_FEATURES_2: asked = &((const VkPhysicalDeviceFeatures2 *)s)->features; break;
      case 1000163000 /* portability subset features */: n = 15; break;
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_16BIT_STORAGE_FEATURES: n = 4; break;
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_MULTIVIEW_FEATURES: n = 3; break;
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_VARIABLE_POINTERS_FEATURES: n = 2; break;
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_SAMPLER_YCBCR_CONVERSION_FEATURES:
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_SHADER_DRAW_PARAMETERS_FEATURES:
      case VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_PROTECTED_MEMORY_FEATURES: n = 1; break;
      default: break;
    }
    if (!n) continue;
    struct { VkBaseOutStructure head; VkBool32 is[15]; } offered = { .head = { .sType = s->sType } };
    chain(ovk_of(gpu), &offered);
    const VkBool32 *want = (const VkBool32 *)(s + 1);
    for (size_t i = 0; i < n; i++)
      if (want[i] && !offered.is[i]) return 0;
  }
  for (size_t i = 0; asked && i < sizeof can / sizeof(VkBool32); i++)
    if (((const VkBool32 *)asked)[i] && !((const VkBool32 *)&can)[i]) return 0;
  return 1;
}
OVK void VKAPI_CALL vkGetPhysicalDeviceProperties2(VkPhysicalDevice gpu, VkPhysicalDeviceProperties2 *p) {
  vkGetPhysicalDeviceProperties(gpu, &p->properties);
  chain(ovk_of(gpu), p->pNext);
  /* Each card has an identity of its own: a program tells them apart by it, and finds the same one again. */
  for (VkBaseOutStructure *s = p->pNext; s; s = s->pNext)
    if (s->sType == VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_ID_PROPERTIES)
      ((VkPhysicalDeviceIDProperties *)s)->deviceUUID[VK_UUID_SIZE - 1] = (uint8_t)('1' + gpu->index);
}
OVK void VKAPI_CALL vkGetPhysicalDeviceFeatures2(VkPhysicalDevice gpu, VkPhysicalDeviceFeatures2 *f) {
  vkGetPhysicalDeviceFeatures(gpu, &f->features);
  chain(ovk_of(gpu), f->pNext);
}

static const VkQueueFamilyProperties family = { VK_QUEUE_GRAPHICS_BIT | VK_QUEUE_COMPUTE_BIT | VK_QUEUE_TRANSFER_BIT, 1, 0, { 1, 1, 1 } };
OVK void VKAPI_CALL vkGetPhysicalDeviceQueueFamilyProperties(VkPhysicalDevice gpu, uint32_t *count, VkQueueFamilyProperties *out) {
  (void)gpu;
  enumerate(count, out, &family, 1, sizeof family);
}
OVK void VKAPI_CALL vkGetPhysicalDeviceQueueFamilyProperties2(VkPhysicalDevice gpu, uint32_t *count, VkQueueFamilyProperties2 *out) {
  (void)gpu;
  if (!out) { *count = 1; return; }
  if (*count) { out->queueFamilyProperties = family; *count = 1; }
}

/* Type 0 lives in the card; type 1 is the program's own memory, sent at each submit that uses it. */
OVK void VKAPI_CALL vkGetPhysicalDeviceMemoryProperties(VkPhysicalDevice gpu, VkPhysicalDeviceMemoryProperties *m) {
  (void)gpu;
  memset(m, 0, sizeof *m);
  m->memoryTypeCount = 2;
  m->memoryTypes[0] = (VkMemoryType){ VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT, 0 };
  m->memoryTypes[1] = (VkMemoryType){ VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT | VK_MEMORY_PROPERTY_HOST_COHERENT_BIT | VK_MEMORY_PROPERTY_HOST_CACHED_BIT, 1 };
  m->memoryHeapCount = 2;
  m->memoryHeaps[0] = (VkMemoryHeap){ 1u << 30, VK_MEMORY_HEAP_DEVICE_LOCAL_BIT };
  m->memoryHeaps[1] = (VkMemoryHeap){ 512u << 20, 0 };
}
OVK void VKAPI_CALL vkGetPhysicalDeviceMemoryProperties2(VkPhysicalDevice gpu, VkPhysicalDeviceMemoryProperties2 *m) {
  vkGetPhysicalDeviceMemoryProperties(gpu, &m->memoryProperties);
}

OVK void VKAPI_CALL vkGetPhysicalDeviceFormatProperties(VkPhysicalDevice gpu, VkFormat format, VkFormatProperties *p) {
  uint32_t can = ovk_of(gpu)->features;
  *p = (VkFormatProperties){ ovk_linear_features(can, format), ovk_format_features(can, format, 0), ovk_format_features(can, format, 1) };
}
OVK void VKAPI_CALL vkGetPhysicalDeviceFormatProperties2(VkPhysicalDevice gpu, VkFormat format, VkFormatProperties2 *p) {
  vkGetPhysicalDeviceFormatProperties(gpu, format, &p->formatProperties);
}
OVK VkResult VKAPI_CALL vkGetPhysicalDeviceImageFormatProperties(VkPhysicalDevice gpu, VkFormat format, VkImageType type,
    VkImageTiling tiling, VkImageUsageFlags usage, VkImageCreateFlags flags, VkImageFormatProperties *p) {
  const struct orivon_vk_hello *h = ovk_of(gpu);
  int linear = tiling == VK_IMAGE_TILING_LINEAR;
  VkFormatFeatureFlags can = linear ? ovk_linear_features(h->features, format) : ovk_format_features(h->features, format, 0);
  memset(p, 0, sizeof *p);
  if ((!linear && tiling != VK_IMAGE_TILING_OPTIMAL) || !can
      /* WebGPU's depth textures are flat, and its block compressed ones 2D. */
      || (type == VK_IMAGE_TYPE_3D && format >= VK_FORMAT_D16_UNORM && format <= VK_FORMAT_D32_SFLOAT_S8_UINT)
      || (type != VK_IMAGE_TYPE_2D && format >= VK_FORMAT_BC1_RGB_UNORM_BLOCK && format <= VK_FORMAT_BC7_SRGB_BLOCK)
      || (linear && (type != VK_IMAGE_TYPE_2D || flags || (usage & VK_IMAGE_USAGE_STORAGE_BIT))) || (flags & VK_IMAGE_CREATE_SPARSE_BINDING_BIT)
      || ((usage & VK_IMAGE_USAGE_STORAGE_BIT) && !(can & VK_FORMAT_FEATURE_STORAGE_IMAGE_BIT))
      || ((usage & VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT) && !(can & VK_FORMAT_FEATURE_COLOR_ATTACHMENT_BIT))
      || ((usage & VK_IMAGE_USAGE_DEPTH_STENCIL_ATTACHMENT_BIT) && !(can & VK_FORMAT_FEATURE_DEPTH_STENCIL_ATTACHMENT_BIT))
      || ((usage & VK_IMAGE_USAGE_INPUT_ATTACHMENT_BIT) && !(can & (VK_FORMAT_FEATURE_COLOR_ATTACHMENT_BIT | VK_FORMAT_FEATURE_DEPTH_STENCIL_ATTACHMENT_BIT))))
    return VK_ERROR_FORMAT_NOT_SUPPORTED;
  uint32_t size = type == VK_IMAGE_TYPE_3D ? h->max_image_3d : h->max_image_2d, mips = 1;
  for (uint32_t s = size; s > 1; s >>= 1) mips++;
  p->maxExtent = (VkExtent3D){ size, type == VK_IMAGE_TYPE_1D ? 1 : size, type == VK_IMAGE_TYPE_3D ? size : 1 };
  p->maxMipLevels = mips;
  p->maxArrayLayers = type == VK_IMAGE_TYPE_3D ? 1 : h->max_layers;
  if (linear) p->maxMipLevels = p->maxArrayLayers = 1;
  p->sampleCounts = VK_SAMPLE_COUNT_1_BIT;
  if (!linear && !ovk_one_sample(format) && type == VK_IMAGE_TYPE_2D && !(flags & VK_IMAGE_CREATE_CUBE_COMPATIBLE_BIT) && !(usage & VK_IMAGE_USAGE_STORAGE_BIT) && (can & (VK_FORMAT_FEATURE_COLOR_ATTACHMENT_BIT | VK_FORMAT_FEATURE_DEPTH_STENCIL_ATTACHMENT_BIT))) p->sampleCounts |= VK_SAMPLE_COUNT_4_BIT;
  p->maxResourceSize = 1u << 31; /* the least a driver may say; a larger allocation still fails when made */
  return VK_SUCCESS;
}
OVK VkResult VKAPI_CALL vkGetPhysicalDeviceImageFormatProperties2(VkPhysicalDevice gpu, const VkPhysicalDeviceImageFormatInfo2 *i, VkImageFormatProperties2 *p) {
  return vkGetPhysicalDeviceImageFormatProperties(gpu, i->format, i->type, i->tiling, i->usage, i->flags, &p->imageFormatProperties);
}
OVK void VKAPI_CALL vkGetPhysicalDeviceSparseImageFormatProperties(VkPhysicalDevice gpu, VkFormat f, VkImageType t,
    VkSampleCountFlagBits s, VkImageUsageFlags u, VkImageTiling l, uint32_t *count, VkSparseImageFormatProperties *p) {
  (void)gpu; (void)f; (void)t; (void)s; (void)u; (void)l; (void)p; *count = 0;
}
OVK void VKAPI_CALL vkGetPhysicalDeviceSparseImageFormatProperties2(VkPhysicalDevice gpu, const VkPhysicalDeviceSparseImageFormatInfo2 *i,
    uint32_t *count, VkSparseImageFormatProperties2 *p) {
  (void)gpu; (void)i; (void)p; *count = 0;
}
OVK void VKAPI_CALL vkGetPhysicalDeviceExternalBufferProperties(VkPhysicalDevice gpu, const VkPhysicalDeviceExternalBufferInfo *i, VkExternalBufferProperties *p) {
  (void)gpu; (void)i; memset(&p->externalMemoryProperties, 0, sizeof p->externalMemoryProperties);
}
OVK void VKAPI_CALL vkGetPhysicalDeviceExternalFenceProperties(VkPhysicalDevice gpu, const VkPhysicalDeviceExternalFenceInfo *i, VkExternalFenceProperties *p) {
  (void)gpu; (void)i; p->exportFromImportedHandleTypes = p->compatibleHandleTypes = 0; p->externalFenceFeatures = 0;
}
OVK void VKAPI_CALL vkGetPhysicalDeviceExternalSemaphoreProperties(VkPhysicalDevice gpu, const VkPhysicalDeviceExternalSemaphoreInfo *i, VkExternalSemaphoreProperties *p) {
  (void)gpu; (void)i; p->exportFromImportedHandleTypes = p->compatibleHandleTypes = 0; p->externalSemaphoreFeatures = 0;
}
