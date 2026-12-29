/* Commands of 1.0 and 1.1 that WebGPU cannot carry. They are here so that a program links, and say so. */
#include "ovk.h"

OVK VkResult VKAPI_CALL vkCreateSamplerYcbcrConversion(VkDevice d, const VkSamplerYcbcrConversionCreateInfo *i, const VkAllocationCallbacks *a, VkSamplerYcbcrConversion *out) {
  (void)d; (void)i; (void)a; (void)out;
  OVK_UNSUPPORTED("YCbCr conversion");
  return VK_ERROR_FEATURE_NOT_PRESENT;
}
OVK void VKAPI_CALL vkDestroySamplerYcbcrConversion(VkDevice d, VkSamplerYcbcrConversion c, const VkAllocationCallbacks *a) { (void)d; (void)c; (void)a; }
OVK void VKAPI_CALL vkGetDeviceGroupPeerMemoryFeatures(VkDevice d, uint32_t heap, uint32_t local, uint32_t remote, VkPeerMemoryFeatureFlags *f) {
  (void)d; (void)heap; (void)local; (void)remote;
  *f = 0;
}
// Of 1.3, which the device does not say it is: a program built to use dynamic rendering where it finds it still links.
OVK void VKAPI_CALL vkCmdBeginRendering(VkCommandBuffer cb, const VkRenderingInfo *i) { (void)cb; (void)i; OVK_UNSUPPORTED("dynamic rendering"); }
OVK void VKAPI_CALL vkCmdEndRendering(VkCommandBuffer cb) { (void)cb; }
