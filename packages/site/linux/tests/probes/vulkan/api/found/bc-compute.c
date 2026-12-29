#include "vkq.h"
#include "shaders.h"
#include "gfx.h"
int main(void) {
  setup();
  for (int round = 0; round < 3; round++) {
  /* BC1, 8x4: block 0 solid red, block 1 solid blue */
  uint8_t data[16] = { 0x00,0xf8,0x00,0xf8, 0,0,0,0,  0x1f,0x00,0x1f,0x00, 0,0,0,0 };
  Image i = image(VK_FORMAT_BC1_RGBA_UNORM_BLOCK, 8, 4, VK_IMAGE_USAGE_SAMPLED_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT, VK_IMAGE_TILING_OPTIMAL);
  Buf from = buffer(16, VK_BUFFER_USAGE_TRANSFER_SRC_BIT), out = buffer(128, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT);
  memcpy(from.map, data, 16);
  VkCommandBuffer c = begin();
  barrier(c, i.i, 1, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_GENERAL);
  VkBufferImageCopy r = { .imageSubresource = { 1, 0, 0, 1 }, .imageExtent = { 8, 4, 1 } };
  vkCmdCopyBufferToImage(c, from.b, i.i, VK_IMAGE_LAYOUT_GENERAL, 1, &r);
  run(c);
  VkImageView v = view(&i, 1);
  compute(spv_sample_f, sizeof spv_sample_f, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, v, 0, &out, VK_FILTER_NEAREST);
  float *f = out.map;
  for (int k = 0; k < 8; k++) printf("texel %d (%d,%d): %.3f %.3f %.3f %.3f\n", k, k, k / 3, f[4*k], f[4*k+1], f[4*k+2], f[4*k+3]);
  vkDestroyImageView(dev, v, 0); unbuffer(&from); unbuffer(&out); unimage(&i);
  }
  return 0;
}
