/* Copies, blits and clears. */
#include "ovk.h"
#include "command.h"

#define GROW(n) uint32_t *w = malloc((size_t)(n) * 4); if (!w) { c->stream.failed = 1; return; }

OVK void VKAPI_CALL vkCmdCopyBuffer(CB c, VkBuffer src, VkBuffer dst, uint32_t n, const VkBufferCopy *r) {
  struct ovk_buffer *s = OVK_OBJECT(ovk_buffer, src), *d = OVK_OBJECT(ovk_buffer, dst);
  if (n > 4096) return;
  for (uint32_t k = 0; k < n; k++) {
    ovk_access(&c->accesses, s, r[k].srcOffset, r[k].srcOffset + r[k].size, OVK_READ);
    ovk_access(&c->accesses, d, r[k].dstOffset, r[k].dstOffset + r[k].size, OVK_WRITE);
  }
  GROW(3 + n * 6);
  w[0] = s->id; w[1] = d->id; w[2] = n;
  for (uint32_t k = 0; k < n; k++) {
    ovk_u64(w + 3 + k * 6, r[k].srcOffset);
    ovk_u64(w + 5 + k * 6, r[k].dstOffset);
    ovk_u64(w + 7 + k * 6, r[k].size);
  }
  ovk_cmd(c, CMD_COPY_BUFFER, w, 3 + n * 6);
  free(w);
}
/* From a copy's offset in its buffer to past its last byte: rows of `row` texels, `rows` of them a slice. */
static uint64_t copy_bytes(const struct ovk_image *i, const VkBufferImageCopy *r, uint64_t row, uint64_t rows) {
  VkFormat f = i->info.format;
  uint32_t block = f >= VK_FORMAT_BC1_RGB_UNORM_BLOCK && f <= VK_FORMAT_BC7_SRGB_BLOCK ? 4 : 1, bytes = ovk_format_bytes(f);
  if (r->imageSubresource.aspectMask == VK_IMAGE_ASPECT_STENCIL_BIT) bytes = 1;
  else if (f == VK_FORMAT_D32_SFLOAT_S8_UINT || !bytes) bytes = 4;
  uint64_t slices = (uint64_t)r->imageExtent.depth * r->imageSubresource.layerCount;
  if (!slices || !r->imageExtent.width || !r->imageExtent.height) return 0;
  uint64_t down = (r->imageExtent.height + block - 1) / block, across = (r->imageExtent.width + block - 1) / block;
  return (((slices - 1) * ((rows + block - 1) / block) + down - 1) * ((row + block - 1) / block) + across) * bytes;
}
static void buffer_image(CB c, uint16_t op, uint32_t a, uint32_t b, uint32_t n, const VkBufferImageCopy *r) {
  if (n > 4096) return;
  GROW(3 + n * 15);
  w[0] = a; w[1] = b; w[2] = n;
  for (uint32_t k = 0; k < n; k++) {
    uint32_t *o = w + 3 + k * 15;
    const VkBufferImageCopy *i = &r[k];
    ovk_u64(o, i->bufferOffset);
    o[2] = i->bufferRowLength; o[3] = i->bufferImageHeight;
    o[4] = i->imageSubresource.aspectMask; o[5] = i->imageSubresource.mipLevel;
    o[6] = i->imageSubresource.baseArrayLayer; o[7] = i->imageSubresource.layerCount;
    o[8] = i->imageOffset.x; o[9] = i->imageOffset.y; o[10] = i->imageOffset.z;
    o[11] = i->imageExtent.width; o[12] = i->imageExtent.height; o[13] = i->imageExtent.depth;
    o[14] = 0;
  }
  ovk_cmd(c, op, w, 3 + n * 15);
  free(w);
}
OVK void VKAPI_CALL vkCmdCopyBufferToImage(CB c, VkBuffer src, VkImage dst, VkImageLayout l, uint32_t n, const VkBufferImageCopy *r) {
  (void)l;
  struct ovk_buffer *s = OVK_OBJECT(ovk_buffer, src);
  /* The display copies to the image from the program's memory: the card's buffer need not have it. */
  ovk_access(&c->accesses, s, 0, s->size, OVK_SOURCE);
  ovk_linear_touch(c, OVK_OBJECT(ovk_image, dst), 1);
  buffer_image(c, CMD_BUFFER_TO_IMAGE, s->id, OVK_OBJECT(ovk_image, dst)->id, n, r);
}
OVK void VKAPI_CALL vkCmdCopyImageToBuffer(CB c, VkImage src, VkImageLayout l, VkBuffer dst, uint32_t n, const VkBufferImageCopy *r) {
  (void)l;
  struct ovk_buffer *d = OVK_OBJECT(ovk_buffer, dst);
  struct ovk_image *i = OVK_OBJECT(ovk_image, src);
  for (uint32_t k = 0; k < n && k < 4096; k++) {
    uint64_t row = r[k].bufferRowLength ? r[k].bufferRowLength : r[k].imageExtent.width;
    uint64_t rows = r[k].bufferImageHeight ? r[k].bufferImageHeight : r[k].imageExtent.height;
    /* What a copy of rows padded past the image leaves between them, the buffer keeps: the card gets it first. */
    uint64_t end = r[k].bufferOffset + copy_bytes(i, &r[k], row, rows);
    if (row != r[k].imageExtent.width || rows != r[k].imageExtent.height) ovk_access(&c->accesses, d, r[k].bufferOffset, end, OVK_READ);
    ovk_access(&c->accesses, d, r[k].bufferOffset, end, OVK_WRITE);
  }
  ovk_linear_touch(c, i, 0);
  buffer_image(c, CMD_IMAGE_TO_BUFFER, i->id, d->id, n, r);
}
OVK void VKAPI_CALL vkCmdCopyImage(CB c, VkImage src, VkImageLayout sl, VkImage dst, VkImageLayout dl, uint32_t n, const VkImageCopy *r) {
  (void)sl; (void)dl;
  if (n > 4096) return;
  ovk_linear_touch(c, OVK_OBJECT(ovk_image, src), 0);
  ovk_linear_touch(c, OVK_OBJECT(ovk_image, dst), 1);
  GROW(3 + n * 15);
  w[0] = OVK_OBJECT(ovk_image, src)->id; w[1] = OVK_OBJECT(ovk_image, dst)->id; w[2] = n;
  for (uint32_t k = 0; k < n; k++) {
    uint32_t *o = w + 3 + k * 15;
    const VkImageCopy *i = &r[k];
    o[0] = i->srcSubresource.mipLevel; o[1] = i->srcSubresource.baseArrayLayer;
    o[2] = i->srcOffset.x; o[3] = i->srcOffset.y; o[4] = i->srcOffset.z;
    o[5] = i->dstSubresource.mipLevel; o[6] = i->dstSubresource.baseArrayLayer;
    o[7] = i->dstOffset.x; o[8] = i->dstOffset.y; o[9] = i->dstOffset.z;
    o[10] = i->extent.width; o[11] = i->extent.height; o[12] = i->extent.depth;
    o[13] = i->srcSubresource.layerCount; o[14] = i->srcSubresource.aspectMask;
  }
  ovk_cmd(c, CMD_COPY_IMAGE, w, 3 + n * 15);
  free(w);
}
OVK void VKAPI_CALL vkCmdBlitImage(CB c, VkImage src, VkImageLayout sl, VkImage dst, VkImageLayout dl, uint32_t n, const VkImageBlit *r, VkFilter filter) {
  (void)sl; (void)dl;
  if (n > 4096) return;
  ovk_linear_touch(c, OVK_OBJECT(ovk_image, src), 0);
  ovk_linear_touch(c, OVK_OBJECT(ovk_image, dst), 1);
  GROW(4 + n * 13);
  w[0] = OVK_OBJECT(ovk_image, src)->id; w[1] = OVK_OBJECT(ovk_image, dst)->id; w[2] = filter; w[3] = n;
  for (uint32_t k = 0; k < n; k++) {
    uint32_t *o = w + 4 + k * 13;
    const VkImageBlit *i = &r[k];
    o[0] = i->srcSubresource.mipLevel; o[1] = i->srcSubresource.baseArrayLayer;
    o[2] = i->srcOffsets[0].x; o[3] = i->srcOffsets[0].y; o[4] = i->srcOffsets[1].x; o[5] = i->srcOffsets[1].y;
    o[6] = i->dstSubresource.mipLevel; o[7] = i->dstSubresource.baseArrayLayer;
    o[8] = i->dstOffsets[0].x; o[9] = i->dstOffsets[0].y; o[10] = i->dstOffsets[1].x; o[11] = i->dstOffsets[1].y;
    o[12] = i->srcSubresource.layerCount;
    /* A 3D image's slices go where an array's layers do, each side by its own type. */
    if (OVK_OBJECT(ovk_image, dst)->info.imageType == VK_IMAGE_TYPE_3D) o[7] = i->dstOffsets[0].z;
    if (OVK_OBJECT(ovk_image, src)->info.imageType == VK_IMAGE_TYPE_3D) {
      /* One scaled along its depth is given no width, which the display says it cannot draw. A 2D destination
       * takes one slice. */
      int32_t deep = i->srcOffsets[1].z - i->srcOffsets[0].z;
      o[1] = i->srcOffsets[0].z; o[12] = deep;
      if (deep <= 0 || deep != i->dstOffsets[1].z - i->dstOffsets[0].z) { o[4] = o[2]; o[12] = 1; }
    }
  }
  ovk_cmd(c, CMD_BLIT, w, 4 + n * 13);
  free(w);
}
OVK void VKAPI_CALL vkCmdClearColorImage(CB c, VkImage image, VkImageLayout l, const VkClearColorValue *color, uint32_t n, const VkImageSubresourceRange *r) {
  (void)l;
  struct ovk_image *i = OVK_OBJECT(ovk_image, image);
  ovk_linear_touch(c, i, 1);
  for (uint32_t k = 0; k < n; k++) {
    uint32_t w[9] = { i->id, color->uint32[0], color->uint32[1], color->uint32[2], color->uint32[3], r[k].baseMipLevel,
      r[k].levelCount == VK_REMAINING_MIP_LEVELS ? i->info.mipLevels - r[k].baseMipLevel : r[k].levelCount, r[k].baseArrayLayer,
      r[k].layerCount == VK_REMAINING_ARRAY_LAYERS ? i->info.arrayLayers - r[k].baseArrayLayer : r[k].layerCount };
    ovk_cmd(c, CMD_CLEAR_COLOR, w, 9);
  }
}
OVK void VKAPI_CALL vkCmdClearDepthStencilImage(CB c, VkImage image, VkImageLayout l, const VkClearDepthStencilValue *v, uint32_t n, const VkImageSubresourceRange *r) {
  (void)l;
  struct ovk_image *i = OVK_OBJECT(ovk_image, image);
  for (uint32_t k = 0; k < n; k++) {
    uint32_t w[8] = { i->id, ovk_bits(v->depth), v->stencil, r[k].aspectMask, r[k].baseMipLevel,
      r[k].levelCount == VK_REMAINING_MIP_LEVELS ? i->info.mipLevels - r[k].baseMipLevel : r[k].levelCount, r[k].baseArrayLayer,
      r[k].layerCount == VK_REMAINING_ARRAY_LAYERS ? i->info.arrayLayers - r[k].baseArrayLayer : r[k].layerCount };
    ovk_cmd(c, CMD_CLEAR_DEPTH, w, 8);
  }
}
OVK void VKAPI_CALL vkCmdFillBuffer(CB c, VkBuffer buffer, VkDeviceSize offset, VkDeviceSize size, uint32_t data) {
  struct ovk_buffer *b = OVK_OBJECT(ovk_buffer, buffer);
  ovk_access(&c->accesses, b, offset, size == VK_WHOLE_SIZE ? offset + ((b->size - offset) & ~(VkDeviceSize)3) : offset + size, OVK_WRITE);
  uint32_t w[6] = { b->id, 0, 0, 0, 0, data };
  ovk_u64(w + 1, offset);
  ovk_u64(w + 3, size == VK_WHOLE_SIZE ? (b->size - offset) & ~(VkDeviceSize)3 : size);
  ovk_cmd(c, CMD_FILL, w, 6);
}
OVK void VKAPI_CALL vkCmdUpdateBuffer(CB c, VkBuffer buffer, VkDeviceSize offset, VkDeviceSize size, const void *data) {
  struct ovk_buffer *b = ovk_writes(c, buffer, offset, offset + size);
  if (size > 65536) return;
  uint32_t w[4] = { b->id, 0, 0, (uint32_t)size };
  ovk_u64(w + 1, offset);
  ovk_put(&c->stream, CMD_UPDATE, w, 4, data, (size_t)size);
}
OVK void VKAPI_CALL vkCmdClearAttachments(CB c, uint32_t n, const VkClearAttachment *a, uint32_t nr, const VkClearRect *r) {
  uint32_t w[2 + 9 * 6 + 64 * 4];
  if (n > 9 || nr > 64) { OVK_UNSUPPORTED("more than 64 rectangles in one clear of attachments"); return; }
  uint32_t *o = w;
  *o++ = n;
  for (uint32_t k = 0; k < n; k++) {
    *o++ = a[k].aspectMask;
    *o++ = a[k].colorAttachment;
    if (a[k].aspectMask & VK_IMAGE_ASPECT_COLOR_BIT) memcpy(o, &a[k].clearValue, 16);
    else { o[0] = ovk_bits(a[k].clearValue.depthStencil.depth); o[1] = a[k].clearValue.depthStencil.stencil; o[2] = o[3] = 0; }
    o += 4;
  }
  *o++ = nr;
  for (uint32_t k = 0; k < nr; k++) {
    if (r[k].baseArrayLayer || r[k].layerCount > 1) OVK_UNSUPPORTED("a clear of attachment layers");
    *o++ = r[k].rect.offset.x; *o++ = r[k].rect.offset.y; *o++ = r[k].rect.extent.width; *o++ = r[k].rect.extent.height;
  }
  ovk_cmd(c, CMD_CLEAR_ATTACHMENTS, w, (uint32_t)(o - w));
}
OVK void VKAPI_CALL vkCmdResolveImage(CB c, VkImage s, VkImageLayout sl, VkImage d, VkImageLayout dl, uint32_t n, const VkImageResolve *r) {
  (void)sl; (void)dl;
  if (n > 256) return;
  ovk_linear_touch(c, OVK_OBJECT(ovk_image, s), 0);
  ovk_linear_touch(c, OVK_OBJECT(ovk_image, d), 1);
  GROW(3 + n * 11);
  w[0] = OVK_OBJECT(ovk_image, s)->id; w[1] = OVK_OBJECT(ovk_image, d)->id; w[2] = n;
  for (uint32_t k = 0; k < n; k++) {
    uint32_t *o = w + 3 + k * 11;
    const VkImageResolve *i = &r[k];
    o[0] = i->srcSubresource.mipLevel; o[1] = i->srcSubresource.baseArrayLayer; o[2] = i->srcOffset.x; o[3] = i->srcOffset.y;
    o[4] = i->dstSubresource.mipLevel; o[5] = i->dstSubresource.baseArrayLayer; o[6] = i->dstOffset.x; o[7] = i->dstOffset.y;
    o[8] = i->extent.width; o[9] = i->extent.height; o[10] = i->srcSubresource.layerCount;
  }
  ovk_cmd(c, CMD_RESOLVE, w, 3 + n * 11);
  free(w);
}
