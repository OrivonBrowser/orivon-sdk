/* A program writes coherent memory while a submit that writes other bytes of the same buffer runs: after the wait,
 * its writes and the card's both stand. */
#include <vulkan/vulkan.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include "vkq.h"

enum { N = 1 << 20, BIG = 1 << 23 };

static int all(const uint8_t *p, size_t from, size_t to, uint8_t v) {
  for (size_t i = from; i < to; i++) if (p[i] != v) return 0;
  return 1;
}

/* Work enough that the submit after it is still running when the program writes again. */
static void busy(Buf *a, Buf *b, VkFence f) {
  VkCommandBuffer c = begin();
  VkBufferCopy whole = { 0, 0, BIG };
  for (int i = 0; i < 400; i++) vkCmdCopyBuffer(c, a->b, b->b, 1, &whole);
  OK(vkEndCommandBuffer(c));
  VkSubmitInfo s = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &c };
  OK(vkQueueSubmit(queue, 1, &s, f));
}

/* `late`: the program writes once the display has surely read its memory and before the card is done, which a
 * busy machine does by itself now and then. */
static void round_of(const char *id, int how, int late) {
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
  Buf a = { 0 }, b = { 0 };
  if (late) {
    a = buffer(BIG, VK_BUFFER_USAGE_TRANSFER_SRC_BIT);
    b = buffer(BIG, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
    busy(&a, &b, VK_NULL_HANDLE);
  }
  VkSubmitInfo s = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &c };
  OK(vkQueueSubmit(queue, 1, &s, f));
  if (late) usleep(100000);
  int running = late && vkGetFenceStatus(dev, f) == VK_NOT_READY;
  size_t end = how == 1 ? 1002 : N / 2;
  memset(d + end, 0x33, N - end);
  if (how == 1) d[0] = 0x33;
  OK(vkWaitForFences(dev, 1, &f, VK_TRUE, ~0ull));
  int card = all(d, how == 1 ? 1 : 0, end, 0x11), mine = all(d, end, N, 0x33) && (how != 1 || d[0] == 0x33);
  check(card && mine, id, "card's bytes %s, the program's %s", card ? "there" : "lost", mine ? "there" : "lost");
  /* Said, not judged: a card quick enough to be done first proves nothing about the order. */
  if (late) printf("# %s: the submit was %s when the program wrote\n", id, running ? "running" : "done");
  if (late) { OK(vkQueueWaitIdle(queue)); unbuffer(&a); unbuffer(&b); }
  vkDestroyFence(dev, f, 0);
  unbuffer(&src);
  unbuffer(&dst);
}

/* Rows of an image copied into a buffer with room between them: that room is the program's. */
static void padded(const char *id) {
  Buf a = buffer(BIG, VK_BUFFER_USAGE_TRANSFER_SRC_BIT), b = buffer(BIG, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  Buf out = buffer(16 * 8 * 4, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  uint8_t *d = out.map;
  memset(d, 0x22, 16 * 8 * 4);
  VkImage img;
  VkImageCreateInfo ii = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType = VK_IMAGE_TYPE_2D, .format = VK_FORMAT_R8G8B8A8_UNORM, .extent = { 8, 8, 1 },
    .mipLevels = 1, .arrayLayers = 1, .samples = VK_SAMPLE_COUNT_1_BIT, .usage = VK_IMAGE_USAGE_TRANSFER_SRC_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT };
  OK(vkCreateImage(dev, &ii, 0, &img));
  VkMemoryRequirements need;
  vkGetImageMemoryRequirements(dev, img, &need);
  VkMemoryAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = need.size };
  while (!(need.memoryTypeBits >> ai.memoryTypeIndex & 1)) ai.memoryTypeIndex++;
  VkDeviceMemory mem;
  OK(vkAllocateMemory(dev, &ai, 0, &mem));
  OK(vkBindImageMemory(dev, img, mem, 0));
  VkCommandBuffer c = begin();
  VkImageMemoryBarrier to = { .sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER, .image = img, .newLayout = VK_IMAGE_LAYOUT_GENERAL,
    .dstAccessMask = VK_ACCESS_TRANSFER_WRITE_BIT, .subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 1 } };
  vkCmdPipelineBarrier(c, VK_PIPELINE_STAGE_TOP_OF_PIPE_BIT, VK_PIPELINE_STAGE_TRANSFER_BIT, 0, 0, 0, 0, 0, 1, &to);
  VkClearColorValue ones = { { 1, 1, 1, 1 } };
  vkCmdClearColorImage(c, img, VK_IMAGE_LAYOUT_GENERAL, &ones, 1, &to.subresourceRange);
  VkMemoryBarrier then = { .sType = VK_STRUCTURE_TYPE_MEMORY_BARRIER, .srcAccessMask = VK_ACCESS_TRANSFER_WRITE_BIT, .dstAccessMask = VK_ACCESS_TRANSFER_READ_BIT };
  vkCmdPipelineBarrier(c, VK_PIPELINE_STAGE_TRANSFER_BIT, VK_PIPELINE_STAGE_TRANSFER_BIT, 0, 1, &then, 0, 0, 0, 0);
  VkBufferImageCopy r = { 0, 16, 8, { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, { 0, 0, 0 }, { 8, 8, 1 } };
  vkCmdCopyImageToBuffer(c, img, VK_IMAGE_LAYOUT_GENERAL, out.b, 1, &r);
  OK(vkEndCommandBuffer(c));
  busy(&a, &b, VK_NULL_HANDLE);
  VkSubmitInfo s = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &c };
  OK(vkQueueSubmit(queue, 1, &s, VK_NULL_HANDLE));
  usleep(100000);
  for (int y = 0; y < 8; y++) memset(d + y * 64 + 32, 0x33, 32);
  OK(vkQueueWaitIdle(queue));
  int card = 1, mine = 1;
  /* The last row's padding lies past what the copy covers. */
  for (int y = 0; y < 8; y++) card &= all(d, y * 64, y * 64 + 32, 0xff), mine &= all(d, y * 64 + 32, y * 64 + 64, 0x33);
  check(card && mine, id, "card's bytes %s, the program's %s", card ? "there" : "lost", mine ? "there" : "lost");
  vkDestroyImage(dev, img, 0);
  vkFreeMemory(dev, mem, 0);
  unbuffer(&out);
  unbuffer(&a);
  unbuffer(&b);
}

int main(void) {
  setup();
  round_of("mem.coherent-while-copy", 0, 0);
  round_of("mem.coherent-while-odd-copy", 1, 0);
  round_of("mem.coherent-while-fill", 2, 0);
  round_of("mem.coherent-late-copy", 0, 1);
  round_of("mem.coherent-late-odd-copy", 1, 1);
  round_of("mem.coherent-late-fill", 2, 1);
  padded("mem.coherent-late-padded-rows");
  return done();
}
