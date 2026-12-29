// Indexed draws over a large mapped vertex buffer: each frame draws vertices that no frame drew before, or moves
// drawn ones, by new indices or the same, with vertex offsets both ways, 16 and 32 bits, and a strip that restarts.
// What the driver does not send shows as a triangle in the wrong place.
#include "vkt.h"
#include "draw.h"
#include "shaders.h"

#define VERTICES 200000
struct vertex { float at[2], color[3]; };

/* Triangle `t` of a row per frame `row`, its three corners at v[0..2]. */
static void place(struct vertex *v, int row, int t, int shade) {
  float x = -0.95f + (float)t * 0.11f, y = -0.95f + (float)row * 0.27f;
  static const float corner[3][2] = { { 0, 0 }, { 0.09f, 0 }, { 0, 0.22f } };
  for (int k = 0; k < 3; k++) v[k] = (struct vertex){ { x + corner[k][0], y + corner[k][1] }, { (float)(shade & 1), (float)(shade >> 1 & 1), 1 } };
}

int main(void) {
  vkt_open(0, 0);
  struct pass p = vkt_pass(320, 240, 0);
  struct buffer vb = vkt_buffer(VERTICES * sizeof(struct vertex), VK_BUFFER_USAGE_VERTEX_BUFFER_BIT, HOST, 0);
  struct vertex *v = vb.map;
  memset(v, 0, VERTICES * sizeof *v);
  struct buffer ib = vkt_buffer(4096, VK_BUFFER_USAGE_INDEX_BUFFER_BIT | VK_BUFFER_USAGE_TRANSFER_DST_BIT, HOST, 0);
  uint32_t *i32 = ib.map;
  uint16_t *i16 = ib.map;
  uint32_t later[48];
  struct buffer staging = vkt_buffer(sizeof later, VK_BUFFER_USAGE_TRANSFER_SRC_BIT, HOST, 0);

  VkPipelineLayout layout;
  VkPipelineLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO };
  CHECK(vkCreatePipelineLayout(device, &lc, 0, &layout));
  VkVertexInputBindingDescription vbd = { 0, sizeof *v, VK_VERTEX_INPUT_RATE_VERTEX };
  VkVertexInputAttributeDescription attributes[2] = { { 0, 0, VK_FORMAT_R32G32_SFLOAT, 0 }, { 1, 0, VK_FORMAT_R32G32B32_SFLOAT, 8 } };
  VkPipelineVertexInputStateCreateInfo input = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO,
    .vertexBindingDescriptionCount = 1, .pVertexBindingDescriptions = &vbd, .vertexAttributeDescriptionCount = 2, .pVertexAttributeDescriptions = attributes };
  VkShaderModule vs = vkt_shader(big_vert_spv, sizeof big_vert_spv), fs = vkt_shader(triangle_frag_spv, sizeof triangle_frag_spv);
  VkPipeline list = vkt_pipeline(p.pass, layout, vs, fs, 0, &input, VK_CULL_MODE_NONE, 0, 0);
  vkt_topology = VK_PRIMITIVE_TOPOLOGY_TRIANGLE_STRIP;
  vkt_restart = VK_TRUE;
  VkPipeline strip = vkt_pipeline(p.pass, layout, vs, fs, 0, &input, VK_CULL_MODE_NONE, 0, 0);

  for (int frame = 0; frame < 7; frame++) {
    int n = 24, at = 0, offset = 0, first = 0, row = frame, bits = 32;
    switch (frame) {
      case 0: at = 100; break;
      case 1: at = 150000; break;                        /* never drawn before: new indices */
      case 2: at = 100; offset = 90; first = 30; break;  /* offset and first index */
      case 3: at = 100; offset = 90; first = 30; break;  /* the same indices, vertices moved */
      case 4: bits = 16; break;
      case 5: at = 5000; bits = 16; break;               /* strips that restart */
      default: at = 120000; break;                       /* indices the card copies in */
    }
    /* Frame 4: 16-bit indices around 40000, and a negative offset that lands them at vertex 1000. */
    if (frame == 4) { at = 1000; offset = -39000; }
    for (int t = 0; t < n / 3; t++) place(v + (frame == 4 ? at : at + offset) + t * 3, row, frame == 3 ? t + 9 : t, frame + t);
    if (frame == 4) for (int k = 0; k < n; k++) i16[first + k] = (uint16_t)(at - offset + k);
    if (frame == 5) for (int t = 0, k = 0; t < n / 3; t++) { for (int c = 0; c < 3; c++) i16[k++] = (uint16_t)(at + t * 3 + c); i16[k++] = 0xffff; }
    if (frame != 6 && bits == 32) for (int k = 0; k < n; k++) i32[first + k] = (uint32_t)(at + k);
    if (frame == 6) {
      for (int k = 0; k < n; k++) later[k] = (uint32_t)(at + k);
      memcpy(staging.map, later, sizeof later);
      VkCommandBuffer copy = vkt_begin();
      VkBufferCopy all = { 0, 0, sizeof later };
      vkCmdCopyBuffer(copy, staging.b, ib.b, 1, &all);
      vkt_run(copy);
    }
    VkCommandBuffer c = vkt_begin();
    vkt_render(c, &p);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, frame == 5 ? strip : list);
    VkDeviceSize zero = 0;
    vkCmdBindVertexBuffers(c, 0, 1, &vb.b, &zero);
    vkCmdBindIndexBuffer(c, ib.b, 0, bits == 16 ? VK_INDEX_TYPE_UINT16 : VK_INDEX_TYPE_UINT32);
    if (frame == 5) vkCmdDraw(c, 3, 1, (uint32_t)at, 0); /* its first triangle, and then an indexed strip with nothing bound anew */
    vkCmdDrawIndexed(c, (uint32_t)(frame == 5 ? n / 3 * 4 : n), 1, (uint32_t)first, offset, 0);
    vkCmdEndRenderPass(c);
    vkt_run(c);
    char name[16];
    snprintf(name, sizeof name, "indexed%d", frame);
    vkt_picture(name, p.color.i, 320, 240);
  }
  fprintf(stderr, "done\n");
  return 0;
}
