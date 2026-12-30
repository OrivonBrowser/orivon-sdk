/* limit-vk: the Vulkan programs of a page at once (each has one connection), and the memory one may take in buffers. */
#include "limit.h"
#include <vulkan/vulkan.h>
#include <signal.h>
#include <sys/wait.h>
#include <unistd.h>
static VkInstance make (void) {
  VkApplicationInfo app = { .sType = VK_STRUCTURE_TYPE_APPLICATION_INFO, .apiVersion = VK_API_VERSION_1_1 };
  VkInstanceCreateInfo ci = { .sType = VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO, .pApplicationInfo = &app };
  VkInstance i; VkResult r = vkCreateInstance (&ci, NULL, &i); if (r != VK_SUCCESS) return NULL; return i;
}
static VkDevice device (VkInstance i) {
  uint32_t n = 1; VkPhysicalDevice p; if (vkEnumeratePhysicalDevices (i, &n, &p) < 0 || n == 0) return NULL;
  float one = 1; VkDeviceQueueCreateInfo q = { .sType = VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO, .queueCount = 1, .pQueuePriorities = &one };
  VkDeviceCreateInfo ci = { .sType = VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO, .queueCreateInfoCount = 1, .pQueueCreateInfos = &q };
  VkDevice d; return vkCreateDevice (p, &ci, NULL, &d) == VK_SUCCESS ? d : NULL;
}
/* A child that holds a device until it is killed, saying whether it got one. */
static int hold (int out) {
  VkInstance i = make (); VkDevice d = i ? device (i) : NULL;
  if (write (out, d ? "y" : "n", 1) != 1) return 1;
  if (d) for (;;) sleep (1000);
  return 0;
}
/* Buffers of 256 MiB until one is refused: the exit status says how many were made. */
static int buffers (void) {
  VkInstance i = make (); VkDevice d = i ? device (i) : NULL; if (!d) { printf ("no %s\n", i ? "device" : "instance"); return 100; }
  VkBuffer b[24]; int n = 0; VkResult r = VK_SUCCESS;
  for (; n < 24; n++) {
    VkBufferCreateInfo ci = { .sType = VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO, .size = 256u << 20, .usage = VK_BUFFER_USAGE_TRANSFER_DST_BIT };
    r = vkCreateBuffer (d, &ci, NULL, &b[n]); if (r == VK_SUCCESS) r = vkDeviceWaitIdle (d);
    if (r != VK_SUCCESS) break;
  }
  /* The buffer past the bound is refused as Linux refuses one the card has no room for, and the device goes on. */
  VkQueue q; vkGetDeviceQueue (d, 0, 0, &q);
  VkFence f; VkFenceCreateInfo fi = { .sType = VK_STRUCTURE_TYPE_FENCE_CREATE_INFO };
  vkCreateFence (d, &fi, NULL, &f);
  VkResult said = vkQueueSubmit (q, 0, NULL, f);
  if (said == VK_SUCCESS) said = vkWaitForFences (d, 1, &f, VK_TRUE, 5000000000ull);
  printf ("after %d buffers the program is told %d\n", n, said);
  return r == VK_ERROR_OUT_OF_DEVICE_MEMORY && said == VK_SUCCESS ? 1 : said == VK_SUCCESS ? 2 : 3;
}
static int devices (void) {
  pid_t kid[24]; int n = 0, got = 0, p[2];
  for (; n < 20; n++) {
    if (pipe (p) != 0) break;
    kid[n] = fork (); if (kid[n] < 0) break;
    if (kid[n] == 0) { close (p[0]); _exit (hold (p[1])); }
    close (p[1]); char c = 0; ssize_t r = read (p[0], &c, 1); close (p[0]);
    if (r == 1 && c == 'y') got++;
  }
  for (int i = 0; i < n; i++) { kill (kid[i], SIGKILL); waitpid (kid[i], NULL, 0); }
  return got;
}
static int memory (void) {
  pid_t kid = fork (); int status = 0;
  if (kid == 0) _exit (buffers ());
  if (kid < 0) return -1;
  waitpid (kid, &status, 0);
  return WIFEXITED (status) ? WEXITSTATUS (status) : -2;
}
int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  int a = devices (); sleep (2); int b = devices ();
  judge ("H008", "Vulkan programs with a device at once", a, b, 1, 16);
  sleep (3);
  a = memory (); b = memory ();
  judge ("H040", "a program past 2 GiB of buffers is told there is no more device memory and goes on (1), twice", a, b, 1, 1);
  return 0;
}
