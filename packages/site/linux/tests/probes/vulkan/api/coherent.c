/* A program writes coherent memory while a submit that writes other bytes of the same buffer runs: after the wait,
 * its writes and the card's both stand. */
#include <vulkan/vulkan.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "vkq.h"

enum { N = 1 << 20 };

static int all(const uint8_t *p, size_t from, size_t to, uint8_t v) {
  for (size_t i = from; i < to; i++) if (p[i] != v) return 0;
  return 1;
}

static void round_of(const char *id, int how) {
  Buf src = buffer(N, VK_BUFFER_USAGE_TRANSFER_SRC_BIT), dst = buffer(N, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  uint8_t *d = dst.map;
  memset(src.map, 0x11, N);
  memset(d, 0x22, N);
  VkCommandBuffer c = begin();
  VkBufferCopy half = { 0, 0, N / 2 }, odd = { 0, 1, 1001 };
  if (how == 0) vkCmdCopyBuffer(c, src.b, dst.b, 1, &half);
  else if (how == 1) vkCmdCopyBuffer(c, src.b, dst.b, 1, &odd);
  else vkCmdFillBuffer(c, dst.b, 0, N / 2, 0x11111111);
  OK(vkEndCommandBuffer(c));
  VkFence f;
  VkFenceCreateInfo fi = { .sType = VK_STRUCTURE_TYPE_FENCE_CREATE_INFO };
  OK(vkCreateFence(dev, &fi, 0, &f));
  VkSubmitInfo s = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &c };
  OK(vkQueueSubmit(queue, 1, &s, f));
  size_t end = how == 1 ? 1002 : N / 2;
  memset(d + end, 0x33, N - end);
  if (how == 1) d[0] = 0x33;
  OK(vkWaitForFences(dev, 1, &f, VK_TRUE, ~0ull));
  int card = all(d, how == 1 ? 1 : 0, end, 0x11), mine = all(d, end, N, 0x33) && (how != 1 || d[0] == 0x33);
  check(card && mine, id, "card's bytes %s, the program's %s", card ? "there" : "lost", mine ? "there" : "lost");
  vkDestroyFence(dev, f, 0);
  unbuffer(&src);
  unbuffer(&dst);
}

int main(void) {
  setup();
  round_of("mem.coherent-while-copy", 0);
  round_of("mem.coherent-while-odd-copy", 1);
  round_of("mem.coherent-while-fill", 2);
  return done();
}
