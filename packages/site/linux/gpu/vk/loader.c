/* The loader, for the one driver a program is linked with: both calls look a name up among the exports. */
#include "ovk.h"

struct proc { const char *name; PFN_vkVoidFunction at; int device; /* of a device, its queue or its command buffers */ };
#define P(n, d) { #n, (PFN_vkVoidFunction)n, d }
#define ALIAS(n, of, d) { #n, (PFN_vkVoidFunction)of, d }
#include "procs.gen.h"

static const struct proc *find(const char *name) {
  for (size_t i = 0; name && i < sizeof procs / sizeof *procs; i++)
    if (!strcmp(procs[i].name, name)) return &procs[i];
  return 0;
}
PFN_vkVoidFunction ovk_proc(const char *name) {
  const struct proc *p = find(name);
  return p ? p->at : 0;
}
/* The two calls that look names up are not in the table, which they are part of. */
static PFN_vkVoidFunction look(const char *name) {
  if (name && !strcmp(name, "vkGetInstanceProcAddr")) return (PFN_vkVoidFunction)vkGetInstanceProcAddr;
  if (name && !strcmp(name, "vkGetDeviceProcAddr")) return (PFN_vkVoidFunction)vkGetDeviceProcAddr;
  return ovk_proc(name);
}
/* Every export by name, as dlsym of libvulkan.so.1 answers. */
PFN_vkVoidFunction ovk_export(const char *name) { return look(name); }
/* With no instance, the commands that make one and nothing else, as Linux's loader answers. */
static int global(const char *name) {
  static const char *const names[] = { "vkCreateInstance", "vkEnumerateInstanceExtensionProperties", "vkEnumerateInstanceLayerProperties",
    "vkEnumerateInstanceVersion", "vkGetInstanceProcAddr" };
  for (size_t i = 0; name && i < sizeof names / sizeof *names; i++)
    if (!strcmp(name, names[i])) return 1;
  return 0;
}
OVK PFN_vkVoidFunction VKAPI_CALL vkGetInstanceProcAddr(VkInstance instance, const char *name) {
  return instance || global(name) ? look(name) : 0;
}
/* An extension's command answers only on a device made with the extension. */
static int enabled(VkDevice device, const char *name) {
  static const char *const swapchain[] = { "vkCreateSwapchainKHR", "vkDestroySwapchainKHR", "vkGetSwapchainImagesKHR", "vkAcquireNextImageKHR",
    "vkAcquireNextImage2KHR", "vkQueuePresentKHR", "vkGetDeviceGroupPresentCapabilitiesKHR", "vkGetDeviceGroupSurfacePresentModesKHR" };
  for (size_t i = 0; i < sizeof swapchain / sizeof *swapchain; i++)
    if (!strcmp(name, swapchain[i])) return device->swapchain;
  if (!strcmp(name, "vkTrimCommandPoolKHR")) return device->maintenance1;
  size_t length = strlen(name);
  return length < 3 || strcmp(name + length - 3, "KHR") != 0;
}
OVK PFN_vkVoidFunction VKAPI_CALL vkGetDeviceProcAddr(VkDevice device, const char *name) {
  const struct proc *p = find(name);
  if (name && !strcmp(name, "vkGetDeviceProcAddr")) return (PFN_vkVoidFunction)vkGetDeviceProcAddr;
  return p && p->device && enabled(device, name) ? p->at : 0;
}
