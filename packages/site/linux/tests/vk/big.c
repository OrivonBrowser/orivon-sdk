// big <frames> [indexed]: a mapped vertex buffer of 64 MiB of which each frame changes 4 KiB and draws a
// little: what a game keeps mapped. With "indexed" the draw names its vertices by an index buffer.
#include "vkt.h"
#include "draw.h"
#include "shaders.h"
#include <time.h>

#define BYTES (64u << 20)
struct vertex { float at[2], color[3]; };
#define DRAWN 3000

static void place(struct vertex *v, int triangle, int step) {
  float x = -0.95f + (float)((triangle + step) % 100) * 0.019f, y = -0.95f + (float)(triangle / 100) * 0.19f;
  static const float corner[3][2] = { { 0, 0 }, { 0.016f, 0 }, { 0, 0.16f } };
  for (int k = 0; k < 3; k++) v[k] = (struct vertex){ { x + corner[k][0], y + corner[k][1] }, { (float)(k == 0), (float)(k == 1), (float)(k == 2) } };
}
static double seconds(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec + t.tv_nsec * 1e-9;
}

int main(int argc, char **argv) {
  int frames = argc > 1 ? atoi(argv[1]) : 3, indexed = argc > 2;
  vkt_open(0, 0);
  struct pass p = vkt_pass(320, 240, 0);
  struct buffer vb = vkt_buffer(BYTES, VK_BUFFER_USAGE_VERTEX_BUFFER_BIT, HOST, 0);
  struct vertex *v = vb.map;
  memset(v, 0, BYTES);
  for (int t = 0; t < DRAWN / 3; t++) place(v + t * 3, t, 0);
  uint32_t index[DRAWN];
  for (int i = 0; i < DRAWN; i++) index[i] = (uint32_t)i;
  struct buffer ib = vkt_buffer(sizeof index, VK_BUFFER_USAGE_INDEX_BUFFER_BIT, HOST, index);

  VkPipelineLayout layout;
  VkPipelineLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO };
  CHECK(vkCreatePipelineLayout(device, &lc, 0, &layout));
  VkVertexInputBindingDescription vbd = { 0, sizeof *v, VK_VERTEX_INPUT_RATE_VERTEX };
  VkVertexInputAttributeDescription attributes[2] = { { 0, 0, VK_FORMAT_R32G32_SFLOAT, 0 }, { 1, 0, VK_FORMAT_R32G32B32_SFLOAT, 8 } };
  VkPipelineVertexInputStateCreateInfo input = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO,
    .vertexBindingDescriptionCount = 1, .pVertexBindingDescriptions = &vbd, .vertexAttributeDescriptionCount = 2, .pVertexAttributeDescriptions = attributes };
  VkPipeline pipeline = vkt_pipeline(p.pass, layout, vkt_shader(big_vert_spv, sizeof big_vert_spv),
    vkt_shader(triangle_frag_spv, sizeof triangle_frag_spv), 0, &input, VK_CULL_MODE_NONE, 0, 0);
  VkCommandBuffer cb;
  VkCommandBufferAllocateInfo cai = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO, .commandPool = pool, .commandBufferCount = 1 };
  CHECK(vkAllocateCommandBuffers(device, &cai, &cb));
  VkFence fence;
  VkFenceCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FENCE_CREATE_INFO };
  CHECK(vkCreateFence(device, &fc, 0, &fence));
  double start = 0;
  for (int frame = 0; frame < frames; frame++) {
    if (frame == 2) start = seconds();
    // 4 KiB a frame move: 68 triangles of those drawn.
    int first = (frame * 68) % (DRAWN / 3 - 68);
    for (int t = first; t < first + 68; t++) place(v + t * 3, t, frame);
    VkCommandBufferBeginInfo begin = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO };
    CHECK(vkBeginCommandBuffer(cb, &begin));
    vkt_render(cb, &p);
    vkCmdBindPipeline(cb, VK_PIPELINE_BIND_POINT_GRAPHICS, pipeline);
    VkDeviceSize zero = 0;
    vkCmdBindVertexBuffers(cb, 0, 1, &vb.b, &zero);
    if (indexed) {
      vkCmdBindIndexBuffer(cb, ib.b, 0, VK_INDEX_TYPE_UINT32);
      vkCmdDrawIndexed(cb, DRAWN, 1, 0, 0, 0);
    } else vkCmdDraw(cb, DRAWN, 1, 0, 0);
    vkCmdEndRenderPass(cb);
    CHECK(vkEndCommandBuffer(cb));
    VkSubmitInfo si = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &cb };
    CHECK(vkQueueSubmit(queue, 1, &si, fence));
    CHECK(vkWaitForFences(device, 1, &fence, VK_TRUE, 10000000000ull));
    CHECK(vkResetFences(device, 1, &fence));
  }
  if (frames > 2) fprintf(stderr, "device: %.2f ms a frame\n", (seconds() - start) * 1000 / (frames - 2));
  vkt_picture("big", p.color.i, 320, 240);
  fprintf(stderr, "done: %d frames%s\n", frames, indexed ? ", indexed" : "");
  return 0;
}
