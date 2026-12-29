/* Linear images. WebGPU's textures have no layout a program can read, so a linear image is a texture and
 * a buffer in the program's memory beside it: a submit that reaches the image copies the buffer to the
 * texture first, where the program changed it, and the texture back after, where the commands wrote it. */
#include "ovk.h"

#define REGION 15

static void copy(struct ovk_stream *s, uint16_t op, const struct ovk_image *i, uint32_t a, uint32_t b) {
  uint32_t w[3 + REGION] = { a, b, 1 };
  uint32_t *o = w + 3;
  o[2] = i->pitch / ovk_format_bytes(i->info.format); /* rows as texels */
  o[4] = VK_IMAGE_ASPECT_COLOR_BIT;
  o[7] = 1; /* layers */
  o[11] = i->info.extent.width; o[12] = i->info.extent.height; o[13] = 1;
  ovk_put(s, op, w, 3 + REGION, 0, 0);
}

void ovk_linear_bind(struct ovk_image *i, struct ovk_memory *m, VkDeviceSize offset) {
  /* Memory the program cannot map never shows it the image: the texture is all there is. */
  if (!i->pitch || i->shadow || m->type != 1) return;
  struct ovk_buffer *b = calloc(1, sizeof *b);
  if (!b) return;
  b->id = ovk_new_id();
  b->size = (VkDeviceSize)i->pitch * i->info.extent.height;
  if (offset > m->size || b->size > m->size - offset) { free(b); return; }
  b->usage = VK_BUFFER_USAGE_TRANSFER_SRC_BIT | VK_BUFFER_USAGE_TRANSFER_DST_BIT;
  b->memory = m;
  b->offset = offset;
  uint32_t w[4] = { b->id, 0, 0, b->usage };
  ovk_u64(w + 1, b->size);
  ovk_send(OP_BUFFER, w, 4);
  i->shadow = b;
  copy(&i->up, CMD_BUFFER_TO_IMAGE, i, b->id, i->id);
  copy(&i->down, CMD_IMAGE_TO_BUFFER, i, i->id, b->id);
}

void ovk_linear_free(struct ovk_image *i) {
  if (i->shadow) {
    ovk_send(OP_DESTROY, &i->shadow->id, 1);
    ovk_buffer_free(i->shadow);
  }
  free(i->up.data);
  free(i->down.data);
}

void ovk_linear_touch(VkCommandBuffer c, struct ovk_image *i, int writes) {
  if (!i || !i->pitch) return;
  if (ovk_add(&c->linear, i) || (writes && ovk_add(&c->linear_written, i))) c->stream.failed = 1;
}
