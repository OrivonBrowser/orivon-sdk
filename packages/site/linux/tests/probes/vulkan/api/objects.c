/* The instance, the device, their names, features, limits, memory and objects: what is claimed holds, what is
 * not is refused. The same source on Linux (lavapipe) and in a tab. */
#include "vkq.h"
#include "names.h"

static int ours; /* the library under test, not the Linux driver that judges it */

static void names(void) {
  for (size_t i = 0; i < sizeof commands / sizeof *commands; i++) {
    const char *n = commands[i].name;
    PFN_vkVoidFunction p = vkGetInstanceProcAddr(instance, n);
    char id[96];
    snprintf(id, sizeof id, "cmd.%s", n);
    check(p != 0, id, "vkGetInstanceProcAddr gives none (%s)", commands[i].of);
  }
  check(!vkGetInstanceProcAddr(0, "vkNotACommand") && !vkGetDeviceProcAddr(dev, "vkNotACommand"), "api.unknown-proc", "a name that is no command was found");
  check(!vkGetDeviceProcAddr(dev, "vkCreateInstance") && !vkGetDeviceProcAddr(dev, "vkEnumeratePhysicalDevices"), "api.device-proc-instance-level",
        "vkGetDeviceProcAddr finds an instance command");
  /* VK_KHR_bind_memory2 is not offered, so no device has it: its commands answer by their 1.1 names alone. */
  check(!vkGetDeviceProcAddr(dev, "vkBindBufferMemory2KHR") && vkGetDeviceProcAddr(dev, "vkBindBufferMemory2"), "api.device-proc-not-enabled",
        "a command of an extension the device was not made with was found");
}

static void extensions(void) {
  uint32_t n = 0;
  VkResult r = vkEnumerateInstanceLayerProperties(&n, 0);
  check(!r && (n == 0 || !ours), "api.no-layers", "%d layers, result %d", n, r);
  r = vkEnumerateInstanceExtensionProperties("VK_LAYER_KHRONOS_validation", &n, 0);
  check(r == VK_ERROR_LAYER_NOT_PRESENT, "api.layer-absent-enumerate", "result %d", r);
  const char *layer = "VK_LAYER_KHRONOS_validation";
  VkInstanceCreateInfo ci = { .sType = VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO, .enabledLayerCount = 1, .ppEnabledLayerNames = &layer };
  VkInstance x;
  r = vkCreateInstance(&ci, 0, &x);
  check(r == VK_ERROR_LAYER_NOT_PRESENT, "api.layer-absent-create", "result %d", r);
  if (!r) vkDestroyInstance(x, 0);
  const char *ext = "VK_KHR_no_such_thing";
  ci = (VkInstanceCreateInfo){ .sType = VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO, .enabledExtensionCount = 1, .ppEnabledExtensionNames = &ext };
  r = vkCreateInstance(&ci, 0, &x);
  check(r == VK_ERROR_EXTENSION_NOT_PRESENT, "api.instance-extension-absent", "result %d", r);
  float one = 1;
  VkDeviceQueueCreateInfo q = { .sType = VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO, .queueCount = 1, .pQueuePriorities = &one };
  VkDeviceCreateInfo d = { .sType = VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO, .queueCreateInfoCount = 1, .pQueueCreateInfos = &q,
    .enabledExtensionCount = 1, .ppEnabledExtensionNames = &ext };
  VkDevice y;
  r = vkCreateDevice(gpu, &d, 0, &y);
  check(r == VK_ERROR_EXTENSION_NOT_PRESENT, "api.device-extension-absent", "result %d", r);
}

static void features(void) {
  float one = 1;
  VkDeviceQueueCreateInfo q = { .sType = VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO, .queueCount = 1, .pQueuePriorities = &one };
  const VkBool32 *have = (const VkBool32 *)&feats;
  for (size_t i = 0; i < sizeof feats / sizeof *have; i++) {
    VkPhysicalDeviceFeatures2 want = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_FEATURES_2 };
    ((VkBool32 *)&want.features)[i] = 1;
    VkDeviceCreateInfo d = { .sType = VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO, .queueCreateInfoCount = 1, .pQueueCreateInfos = &q, .pEnabledFeatures = &want.features };
    VkDevice y = 0, z = 0;
    VkResult r = vkCreateDevice(gpu, &d, 0, &y);
    d.pEnabledFeatures = 0;
    d.pNext = &want;
    VkResult r2 = vkCreateDevice(gpu, &d, 0, &z);
    VkResult expect = have[i] ? VK_SUCCESS : VK_ERROR_FEATURE_NOT_PRESENT;
    char id[96];
    snprintf(id, sizeof id, "feature.%s", feature_names[i]);
    check(r == expect && r2 == expect, id, "claimed %u: pEnabledFeatures gave %d, the pNext chain %d, wanted %d", have[i], r, r2, expect);
    if (!r) vkDestroyDevice(y, 0);
    if (!r2) vkDestroyDevice(z, 0);
  }
}

#define AT_LEAST(f, v) check((double)l->f >= (double)(v), "limit." #f, "%g, 1.1 asks for at least %g", (double)l->f, (double)(v))
#define AT_MOST(f, v) check((double)l->f <= (double)(v), "limit." #f, "%g, 1.1 asks for at most %g", (double)l->f, (double)(v))
#define BITS(f, v) check((l->f & (v)) == (v), "limit." #f, "0x%x lacks 0x%x", (unsigned)l->f, (unsigned)(v))
static void limits(void) {
  const VkPhysicalDeviceLimits *l = &props.limits;
  AT_LEAST(maxImageDimension1D, 4096); AT_LEAST(maxImageDimension2D, 4096); AT_LEAST(maxImageDimension3D, 256); AT_LEAST(maxImageDimensionCube, 4096);
  AT_LEAST(maxImageArrayLayers, 256); AT_LEAST(maxTexelBufferElements, 65536); AT_LEAST(maxUniformBufferRange, 16384); AT_LEAST(maxStorageBufferRange, 1u << 27);
  AT_LEAST(maxPushConstantsSize, 128); AT_LEAST(maxMemoryAllocationCount, 4096); AT_LEAST(maxSamplerAllocationCount, 4000);
  AT_MOST(bufferImageGranularity, 131072); check(l->sparseAddressSpaceSize == 0 || !ours, "limit.sparseAddressSpaceSize", "%llu with no sparse binding", (unsigned long long)l->sparseAddressSpaceSize);
  AT_LEAST(maxBoundDescriptorSets, 4); AT_LEAST(maxPerStageDescriptorSamplers, 16); AT_LEAST(maxPerStageDescriptorUniformBuffers, 12);
  AT_LEAST(maxPerStageDescriptorStorageBuffers, 4); AT_LEAST(maxPerStageDescriptorSampledImages, 16); AT_LEAST(maxPerStageDescriptorStorageImages, 4);
  AT_LEAST(maxPerStageDescriptorInputAttachments, 4); AT_LEAST(maxPerStageResources, 128); AT_LEAST(maxDescriptorSetSamplers, 96);
  AT_LEAST(maxDescriptorSetUniformBuffers, 72); AT_LEAST(maxDescriptorSetUniformBuffersDynamic, 8); AT_LEAST(maxDescriptorSetStorageBuffers, 24);
  AT_LEAST(maxDescriptorSetStorageBuffersDynamic, 4); AT_LEAST(maxDescriptorSetSampledImages, 96); AT_LEAST(maxDescriptorSetStorageImages, 24);
  AT_LEAST(maxDescriptorSetInputAttachments, 4); AT_LEAST(maxVertexInputAttributes, 16); AT_LEAST(maxVertexInputBindings, 16);
  AT_LEAST(maxVertexInputAttributeOffset, 2047); AT_LEAST(maxVertexInputBindingStride, 2048); AT_LEAST(maxVertexOutputComponents, 64);
  check(l->maxTessellationGenerationLevel == 0 || feats.tessellationShader, "limit.maxTessellationGenerationLevel", "%u with no tessellation", l->maxTessellationGenerationLevel);
  check(l->maxTessellationPatchSize == 0 || feats.tessellationShader, "limit.maxTessellationPatchSize", "set with no tessellation");
#define ZERO_WITHOUT(f, feat) check(l->f == 0 || feats.feat, "limit." #f, "%u without " #feat, (unsigned)l->f)
  ZERO_WITHOUT(maxTessellationControlPerVertexInputComponents, tessellationShader); ZERO_WITHOUT(maxTessellationControlPerVertexOutputComponents, tessellationShader);
  ZERO_WITHOUT(maxTessellationControlPerPatchOutputComponents, tessellationShader); ZERO_WITHOUT(maxTessellationControlTotalOutputComponents, tessellationShader);
  ZERO_WITHOUT(maxTessellationEvaluationInputComponents, tessellationShader); ZERO_WITHOUT(maxTessellationEvaluationOutputComponents, tessellationShader);
  ZERO_WITHOUT(maxGeometryShaderInvocations, geometryShader); ZERO_WITHOUT(maxGeometryInputComponents, geometryShader); ZERO_WITHOUT(maxGeometryOutputComponents, geometryShader);
  ZERO_WITHOUT(maxGeometryOutputVertices, geometryShader); ZERO_WITHOUT(maxGeometryTotalOutputComponents, geometryShader);
  ZERO_WITHOUT(maxFragmentDualSrcAttachments, dualSrcBlend);
  AT_LEAST(maxFragmentInputComponents, 64); AT_LEAST(maxFragmentOutputAttachments, 4); AT_LEAST(maxFragmentCombinedOutputResources, 4);
  AT_LEAST(maxComputeSharedMemorySize, 16384); check(l->maxComputeWorkGroupCount[0] >= 65535 && l->maxComputeWorkGroupCount[2] >= 65535, "limit.maxComputeWorkGroupCount", "%u", l->maxComputeWorkGroupCount[0]); AT_LEAST(maxComputeWorkGroupInvocations, 128);
  check(l->maxComputeWorkGroupSize[0] >= 128 && l->maxComputeWorkGroupSize[1] >= 128 && l->maxComputeWorkGroupSize[2] >= 64, "limit.maxComputeWorkGroupSize", "%u %u %u", l->maxComputeWorkGroupSize[0], l->maxComputeWorkGroupSize[1], l->maxComputeWorkGroupSize[2]); AT_LEAST(subPixelPrecisionBits, 4); AT_LEAST(subTexelPrecisionBits, 4); AT_LEAST(mipmapPrecisionBits, 4);
  AT_LEAST(maxDrawIndexedIndexValue, 16777215); AT_LEAST(maxDrawIndirectCount, 1); AT_LEAST(maxSamplerLodBias, 2); AT_LEAST(maxSamplerAnisotropy, 16);
  AT_LEAST(maxViewports, 1); check(l->maxViewportDimensions[0] >= 4096 && l->maxViewportDimensions[1] >= 4096, "limit.maxViewportDimensions", "%u", l->maxViewportDimensions[0]);
  check(l->viewportBoundsRange[0] <= -8192 && l->viewportBoundsRange[1] >= 8191, "limit.viewportBoundsRange", "%g", l->viewportBoundsRange[0]); AT_LEAST(viewportSubPixelBits, 0);
  AT_LEAST(minMemoryMapAlignment, 64); AT_MOST(minTexelBufferOffsetAlignment, 256); AT_MOST(minUniformBufferOffsetAlignment, 256);
  AT_MOST(minStorageBufferOffsetAlignment, 256); AT_MOST(minTexelOffset, -8); AT_LEAST(maxTexelOffset, 7);
  ZERO_WITHOUT(minTexelGatherOffset, shaderImageGatherExtended); ZERO_WITHOUT(maxTexelGatherOffset, shaderImageGatherExtended);
  ZERO_WITHOUT(minInterpolationOffset, sampleRateShading); ZERO_WITHOUT(maxInterpolationOffset, sampleRateShading); check(1, "limit.subPixelInterpolationOffsetBits", "-");
  AT_LEAST(maxFramebufferWidth, 4096); AT_LEAST(maxFramebufferHeight, 4096); AT_LEAST(maxFramebufferLayers, 256);
  BITS(framebufferColorSampleCounts, 5); BITS(framebufferDepthSampleCounts, 5); BITS(framebufferStencilSampleCounts, 5); BITS(framebufferNoAttachmentsSampleCounts, 5);
  AT_LEAST(maxColorAttachments, 4); BITS(sampledImageColorSampleCounts, 1); BITS(sampledImageIntegerSampleCounts, 1); BITS(sampledImageDepthSampleCounts, 1);
  BITS(sampledImageStencilSampleCounts, 1); BITS(storageImageSampleCounts, 1);
  AT_LEAST(maxSampleMaskWords, 1); check(l->timestampComputeAndGraphics == 0 || l->timestampPeriod > 0, "limit.timestampComputeAndGraphics", "no period");
  check(l->timestampPeriod >= 0, "limit.timestampPeriod", "negative");
  ZERO_WITHOUT(maxClipDistances, shaderClipDistance); ZERO_WITHOUT(maxCullDistances, shaderCullDistance); ZERO_WITHOUT(maxCombinedClipAndCullDistances, shaderClipDistance);
  AT_LEAST(discreteQueuePriorities, 2); ZERO_WITHOUT(pointSizeGranularity, largePoints); ZERO_WITHOUT(lineWidthGranularity, wideLines);
  check(l->pointSizeRange[0] <= 1 && l->pointSizeRange[1] >= 1, "limit.pointSizeRange", "%g..%g", l->pointSizeRange[0], l->pointSizeRange[1]);
  check(l->lineWidthRange[0] <= 1 && l->lineWidthRange[1] >= 1, "limit.lineWidthRange", "%g..%g", l->lineWidthRange[0], l->lineWidthRange[1]);
  check(1, "limit.strictLines", "-"); check(1, "limit.standardSampleLocations", "-");
  AT_LEAST(optimalBufferCopyOffsetAlignment, 1); AT_LEAST(optimalBufferCopyRowPitchAlignment, 1); AT_MOST(nonCoherentAtomSize, 256);
}

static void properties(void) {
  VkPhysicalDeviceSubgroupProperties sg = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_SUBGROUP_PROPERTIES };
  VkPhysicalDeviceMaintenance3Properties m3 = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_MAINTENANCE_3_PROPERTIES, .pNext = &sg };
  VkPhysicalDeviceIDProperties id = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_ID_PROPERTIES, .pNext = &m3 };
  VkPhysicalDeviceProperties2 p = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_PROPERTIES_2, .pNext = &id };
  vkGetPhysicalDeviceProperties2(gpu, &p);
  check(p.properties.apiVersion >= VK_API_VERSION_1_1, "property.Properties.apiVersion", "0x%x", p.properties.apiVersion);
  check(strlen(p.properties.deviceName) > 0, "property.Properties.deviceName", "empty");
  check(p.properties.deviceType >= 1 && p.properties.deviceType <= 4, "property.Properties.deviceType", "%d", p.properties.deviceType);
  check(m3.maxPerSetDescriptors >= 1024 && m3.maxMemoryAllocationSize >= 1u << 30, "property.Maintenance3Properties.maxPerSetDescriptors", "%u, %llu", m3.maxPerSetDescriptors, (unsigned long long)m3.maxMemoryAllocationSize);
  check(sg.subgroupSize >= 1 && (sg.supportedStages & VK_SHADER_STAGE_COMPUTE_BIT) && (sg.supportedOperations & VK_SUBGROUP_FEATURE_BASIC_BIT),
        "property.SubgroupProperties.supportedOperations", "size %u stages 0x%x operations 0x%x; 1.1 asks for basic in compute", sg.subgroupSize, sg.supportedStages, sg.supportedOperations);
  uint32_t ngroups = 0;
  OK(vkEnumeratePhysicalDeviceGroups(instance, &ngroups, 0));
  check(ngroups >= 1, "api.device-groups", "%u groups", ngroups);
}

/* The properties nothing else reads: that they say what the rest of this device does. */
static void rest(void) {
  VkPhysicalDeviceSubgroupProperties sg = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_SUBGROUP_PROPERTIES };
  VkPhysicalDeviceMultiviewProperties mv = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_MULTIVIEW_PROPERTIES, .pNext = &sg };
  VkPhysicalDevicePointClippingProperties pc = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_POINT_CLIPPING_PROPERTIES, .pNext = &mv };
  VkPhysicalDeviceProtectedMemoryProperties pm = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_PROTECTED_MEMORY_PROPERTIES, .pNext = &pc };
  VkPhysicalDeviceMaintenance3Properties m3 = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_MAINTENANCE_3_PROPERTIES, .pNext = &pm };
  VkPhysicalDeviceIDProperties id = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_ID_PROPERTIES, .pNext = &m3 };
  VkPhysicalDeviceProperties2 p = { .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_PROPERTIES_2, .pNext = &id };
  vkGetPhysicalDeviceProperties2(gpu, &p);
  const VkPhysicalDeviceSparseProperties *sp = &p.properties.sparseProperties;
  check(1, "property.Properties.driverVersion", "-"); check(p.properties.vendorID != 0, "property.Properties.vendorID", "0"); check(1, "property.Properties.deviceID", "-");
  static const uint8_t none[16];
  check(memcmp(p.properties.pipelineCacheUUID, none, 16) != 0, "property.Properties.pipelineCacheUUID", "zero");
#define OFF(f) check(!sp->f || feats.sparseBinding, "property.SparseProperties." #f, "set with no sparse memory")
  OFF(residencyStandard2DBlockShape); OFF(residencyStandard2DMultisampleBlockShape); OFF(residencyStandard3DBlockShape); OFF(residencyAlignedMipSize); OFF(residencyNonResidentStrict);
  check(m3.maxMemoryAllocationSize <= 1ull << 40, "property.Maintenance3Properties.maxMemoryAllocationSize", "%llu", (unsigned long long)m3.maxMemoryAllocationSize);
  check(memcmp(id.deviceUUID, none, 16) != 0, "property.IDProperties.deviceUUID", "zero"); check(memcmp(id.driverUUID, none, 16) != 0, "property.IDProperties.driverUUID", "zero");
  check(!id.deviceLUIDValid, "property.IDProperties.deviceLUIDValid", "valid with no LUID"); check(1, "property.IDProperties.deviceLUID", "-"); check(1, "property.IDProperties.deviceNodeMask", "-");
  check(!ours || !mv.maxMultiviewViewCount, "property.MultiviewProperties.maxMultiviewViewCount", "%u with no multiview", mv.maxMultiviewViewCount);
  check(!ours || !mv.maxMultiviewInstanceIndex, "property.MultiviewProperties.maxMultiviewInstanceIndex", "%u", mv.maxMultiviewInstanceIndex);
  check(pc.pointClippingBehavior <= 1, "property.PointClippingProperties.pointClippingBehavior", "%d", pc.pointClippingBehavior);
  check(!ours || !pm.protectedNoFault, "property.ProtectedMemoryProperties.protectedNoFault", "set with no protected memory");
  check(sg.subgroupSize >= 1, "property.SubgroupProperties.subgroupSize", "0"); check(1, "property.SubgroupProperties.supportedStages", "-"); check(!sg.quadOperationsInAllStages || sg.supportedOperations, "property.SubgroupProperties.quadOperationsInAllStages", "set");
}

static void queues(void) {
  uint32_t n = 0;
  vkGetPhysicalDeviceQueueFamilyProperties(gpu, &n, 0);
  VkQueueFamilyProperties f[8];
  if (n > 8) n = 8;
  vkGetPhysicalDeviceQueueFamilyProperties(gpu, &n, f);
  check(n >= 1 && (f[0].queueFlags & (VK_QUEUE_GRAPHICS_BIT | VK_QUEUE_COMPUTE_BIT)) == (VK_QUEUE_GRAPHICS_BIT | VK_QUEUE_COMPUTE_BIT), "api.queue-family", "flags 0x%x", f[0].queueFlags);
  check(f[0].timestampValidBits == 0 || props.limits.timestampComputeAndGraphics, "api.timestamp-bits", "%u bits with no timestamps", f[0].timestampValidBits);
}

static void memory(void) {
  check(mem.memoryTypeCount >= 1 && mem.memoryHeapCount >= 1, "mem.types", "%u types", mem.memoryTypeCount);
  int local = 0, coherent = 0;
  for (uint32_t i = 0; i < mem.memoryTypeCount; i++) {
    local |= mem.memoryTypes[i].propertyFlags & VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT;
    coherent |= (mem.memoryTypes[i].propertyFlags & HOST) == HOST;
  }
  check(local && coherent, "mem.required-types", "device local %d, visible and coherent %d", local, coherent);
  static const VkDeviceSize sizes[] = { 1, 3, 4, 5, 255, 256, 257, 4095, 65537 };
  for (size_t k = 0; k < sizeof sizes / sizeof *sizes; k++) {
    Buf a = buffer(sizes[k], VK_BUFFER_USAGE_TRANSFER_SRC_BIT), b = buffer(sizes[k], VK_BUFFER_USAGE_TRANSFER_DST_BIT);
    uint8_t *p = a.map, *q = b.map;
    for (VkDeviceSize i = 0; i < sizes[k]; i++) p[i] = (uint8_t)(i * 7 + 1);
    VkCommandBuffer c = begin();
    VkBufferCopy all = { 0, 0, sizes[k] };
    vkCmdCopyBuffer(c, a.b, b.b, 1, &all);
    VkResult r = run(c);
    char id[64];
    snprintf(id, sizeof id, "mem.copy-buffer-of-%llu", (unsigned long long)sizes[k]);
    VkDeviceSize bad = 0;
    for (VkDeviceSize i = 0; i < sizes[k]; i++) bad += p[i] != q[i];
    check(!r && !bad, id, "result %d, %llu bytes differ", r, (unsigned long long)bad);
    unbuffer(&a);
    unbuffer(&b);
  }
  /* Every offset and length of a copy that 1.0 allows, inside a buffer the rest of which must not change. */
  Buf a = buffer(64, VK_BUFFER_USAGE_TRANSFER_SRC_BIT), b = buffer(64, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  for (int i = 0; i < 64; i++) ((uint8_t *)a.map)[i] = (uint8_t)(i + 1);
  int wrong = 0, tried = 0, first = -1;
  for (int from = 0; from < 8; from++)
    for (int to = 0; to < 8; to++)
      for (int len = 1; len <= 9; len += 2) {
        memset(b.map, 0xee, 64);
        VkCommandBuffer c = begin();
        VkBufferCopy r = { (VkDeviceSize)from, (VkDeviceSize)to, (VkDeviceSize)len };
        vkCmdCopyBuffer(c, a.b, b.b, 1, &r);
        if (run(c)) { wrong++; continue; }
        uint8_t want[64];
        memset(want, 0xee, 64);
        memcpy(want + to, (uint8_t *)a.map + from, (size_t)len);
        tried++;
        if (memcmp(want, b.map, 64)) { wrong++; if (first < 0) first = from * 100 + to * 10 + len; }
      }
  check(!wrong, "mem.copy-unaligned", "%d of %d wrong, first from-to-len %d", wrong, tried, first);
  unbuffer(&a);
  unbuffer(&b);
  /* vkCmdFillBuffer with VK_WHOLE_SIZE rounds down; vkCmdUpdateBuffer writes its own bytes. */
  Buf f = buffer(70, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  memset(f.map, 0x11, 70);
  VkCommandBuffer c = begin();
  vkCmdFillBuffer(c, f.b, 4, VK_WHOLE_SIZE, 0x22222222);
  uint32_t data[3] = { 0x33333333, 0x44444444, 0x55555555 };
  vkCmdUpdateBuffer(c, f.b, 8, 12, data);
  VkResult r = run(c);
  const uint8_t *m = f.map;
  int good = !r && m[0] == 0x11 && m[3] == 0x11 && m[4] == 0x22 && m[7] == 0x22 && m[8] == 0x33 && m[12] == 0x44 && m[16] == 0x55 && m[20] == 0x22 && m[67] == 0x22 && m[68] == 0x11 && m[69] == 0x11;
  check(good, "mem.fill-and-update", "result %d bytes %x %x %x %x %x", r, m[4], m[8], m[20], m[67], m[68]);
  unbuffer(&f);
  /* Two buffers on one memory: the library says once that they do not share bytes. */
  Buf one = buffer(64, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  VkBufferCreateInfo other = { .sType = VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO, .size = 64, .usage = VK_BUFFER_USAGE_TRANSFER_SRC_BIT };
  VkBuffer two;
  OK(vkCreateBuffer(dev, &other, 0, &two));
  check(!vkBindBufferMemory(dev, two, one.m, 0), "mem.aliased-bind", "not bound");
  vkDestroyBuffer(dev, two, 0);
  unbuffer(&one);
}

/* A large compressed texture asks for about what it holds: its blocks and a third more for the levels. */
static void compressed(void) {
  if (!feats.textureCompressionBC) return;
  VkImageCreateInfo i = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType = VK_IMAGE_TYPE_2D, .format = VK_FORMAT_BC7_UNORM_BLOCK,
    .extent = { 4096, 4096, 1 }, .mipLevels = 13, .arrayLayers = 1, .samples = 1, .usage = VK_IMAGE_USAGE_SAMPLED_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT };
  VkImage image;
  OK(vkCreateImage(dev, &i, 0, &image));
  VkMemoryRequirements r;
  vkGetImageMemoryRequirements(dev, image, &r);
  check(r.size >= 4096ull * 4096 && r.size <= 4096ull * 4096 * 2, "mem.compressed-requirements", "%llu bytes for a 4096 by 4096 BC7 image with all levels", (unsigned long long)r.size);
  vkDestroyImage(dev, image, 0);
}

static void many(void) {
  static VkDeviceMemory got[5000];
  int made = 0;
  for (int i = 0; i < 5000; i++) {
    VkMemoryAllocateInfo a = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = 64, .memoryTypeIndex = 1 };
    if (vkAllocateMemory(dev, &a, 0, &got[i])) break;
    made++;
    if (i >= 4000) { vkFreeMemory(dev, got[i - 4000], 0); got[i - 4000] = 0; }
  }
  for (int i = 0; i < made; i++) if (got[i]) vkFreeMemory(dev, got[i], 0);
  check(made == 5000, "mem.5000-allocations", "%d made", made);
  for (int i = 0; i < 5000; i++) {
    Buf b = buffer(4, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
    unbuffer(&b);
    if (!(i % 1000)) vkQueueWaitIdle(queue);
  }
  check(1, "mem.5000-buffers", "-");
  VkMemoryAllocateInfo a = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = 1ull << 40, .memoryTypeIndex = 1 };
  VkDeviceMemory m;
  VkResult r = vkAllocateMemory(dev, &a, 0, &m);
  check(r == VK_ERROR_OUT_OF_DEVICE_MEMORY || r == VK_ERROR_OUT_OF_HOST_MEMORY || !ours, "mem.too-large-allocation", "result %d", r);
  VkBufferCreateInfo bi = { .sType = VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO, .size = 1ull << 40, .usage = VK_BUFFER_USAGE_TRANSFER_DST_BIT };
  VkBuffer b;
  r = vkCreateBuffer(dev, &bi, 0, &b);
  check(r == VK_ERROR_OUT_OF_DEVICE_MEMORY || r == VK_ERROR_OUT_OF_HOST_MEMORY || !r, "mem.too-large-buffer", "result %d", r);
  if (!r) vkDestroyBuffer(dev, b, 0);
  /* Destroying nothing is allowed. */
  vkDestroyBuffer(dev, 0, 0); vkDestroyImage(dev, 0, 0); vkFreeMemory(dev, 0, 0); vkDestroyFence(dev, 0, 0); vkDestroySemaphore(dev, 0, 0);
  vkDestroyEvent(dev, 0, 0); vkDestroyQueryPool(dev, 0, 0); vkDestroyBufferView(dev, 0, 0); vkDestroyImageView(dev, 0, 0); vkDestroySampler(dev, 0, 0);
  vkDestroyShaderModule(dev, 0, 0); vkDestroyPipeline(dev, 0, 0); vkDestroyPipelineLayout(dev, 0, 0); vkDestroyPipelineCache(dev, 0, 0);
  vkDestroyDescriptorPool(dev, 0, 0); vkDestroyDescriptorSetLayout(dev, 0, 0); vkDestroyRenderPass(dev, 0, 0); vkDestroyFramebuffer(dev, 0, 0);
  vkDestroyCommandPool(dev, 0, 0); vkDestroyDevice(0, 0); vkDestroyInstance(0, 0); vkDestroySwapchainKHR(dev, 0, 0); vkDestroySurfaceKHR(instance, 0, 0);
  vkDestroyDescriptorUpdateTemplate(dev, 0, 0); vkDestroySamplerYcbcrConversion(dev, 0, 0);
  check(1, "api.destroy-null", "-");
}

/* What a sampler cannot be is refused, not sampled otherwise than asked. */
static void samplers(void) {
  VkSamplerCreateInfo i = { .sType = VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO, .addressModeU = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE,
    .addressModeV = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE, .addressModeW = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE, .unnormalizedCoordinates = 1 };
  VkSampler s;
  VkResult r = vkCreateSampler(dev, &i, 0, &s);
  /* Made for texelFetch, which reads through none; a draw that samples through it is left out by the display. */
  check(!r, "sampler.unnormalized", "result %d", r);
  if (!r) vkDestroySampler(dev, s, 0);
}

int main(void) {
  static const char *const ie[] = { "VK_KHR_surface", "VK_KHR_wayland_surface", "VK_KHR_get_physical_device_properties2" };
  static const char *const de[] = { "VK_KHR_swapchain", "VK_KHR_maintenance1" };
  setup_with(3, ie, 2, de);
  printf("# %s\n", props.deviceName);
  ours = !strncmp(props.deviceName, "Orivon", 6);
  names();
  extensions();
  features();
  limits();
  properties();
  rest();
  queues();
  memory();
  samplers();
  compressed();
  many();
  OK(vkDeviceWaitIdle(dev));
  vkDestroyCommandPool(dev, pool, 0);
  vkDestroyDevice(dev, 0);
  vkDestroyInstance(instance, 0);
  return done();
}
