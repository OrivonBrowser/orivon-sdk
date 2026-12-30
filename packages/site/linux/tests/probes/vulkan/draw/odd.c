// What a program does that few do: draws of nothing, state set before its pipeline, a command buffer submitted twice,
// objects destroyed while their submit runs, a viewport past the target, more work in one submit than usual.
#include "lib.h"

static struct target t;
static VkPipeline usual;

static VkCommandBuffer start(void) {
  VkCommandBuffer c = vkt_begin();
  begin_pass(c, &t, 1, 0);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, usual);
  return c;
}
static void finish(VkCommandBuffer c, const char *id) {
  quad(c, -0.5f, -0.5f, 0.5f, 0.5f, 0, 0, 0, 1, 0, 1);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  report(id, &t, 0);
}
#define CASE(name) if (started(name))

int main(int argc, char **argv) {
  only = argc > 1 ? argv[1] : 0;
  base_setup();
  t = target_make(1, 1);
  struct state s = plain();
  usual = pipe_make(&t, &s);
  struct push p = { { -1, -1, 1, 1 }, { 1, 0, 0, 1 }, { 0 } };
#define PUSH(c) vkCmdPushConstants(c, layout, VK_SHADER_STAGE_VERTEX_BIT | VK_SHADER_STAGE_FRAGMENT_BIT, 0, sizeof p, &p)

  CASE("odd.draw.nothing") {
    VkCommandBuffer c = start(); PUSH(c);
    vkCmdDraw(c, 0, 1, 0, 0); vkCmdDraw(c, 6, 0, 0, 0);
    struct buffer i = vkt_buffer(64, VK_BUFFER_USAGE_INDEX_BUFFER_BIT, HOST, 0);
    vkCmdBindIndexBuffer(c, i.b, 0, VK_INDEX_TYPE_UINT16); vkCmdDrawIndexed(c, 0, 1, 0, 0, 0);
    vkCmdDrawIndirect(c, i.b, 0, 0, 16);
    finish(c, "odd.draw.nothing");
  }
  CASE("odd.draw.fewerThanAPrimitive") {
    VkCommandBuffer c = start(); PUSH(c);
    vkCmdDraw(c, 1, 1, 0, 0); vkCmdDraw(c, 2, 1, 0, 0);
    finish(c, "odd.draw.fewerThanAPrimitive");
  }
  CASE("odd.scissor.nothing") {
    VkCommandBuffer c = start(); PUSH(c);
    VkDynamicState d = VK_DYNAMIC_STATE_SCISSOR; struct state q = plain(); q.dyn[0] = d; q.ndyn = 1;
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, pipe_make(&t, &q));
    VkRect2D none = { { 8, 8 }, { 0, 0 } }, past = { { 100, 100 }, { 4, 4 } }, huge = { { 0, 0 }, { 0x7fffffff, 0x7fffffff } };
    vkCmdSetScissor(c, 0, 1, &none); vkCmdDraw(c, 6, 1, 0, 0);
    vkCmdSetScissor(c, 0, 1, &past); vkCmdDraw(c, 6, 1, 0, 0);
    vkCmdSetScissor(c, 0, 1, &huge);
    finish(c, "odd.scissor.nothing");
  }
  CASE("odd.viewport.past") {
    VkCommandBuffer c = start();
    struct state q = plain(); q.viewport = (VkViewport){ -16, -16, 64, 64, 0, 1 };
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, pipe_make(&t, &q));
    quad(c, -0.5f, -0.5f, 0.25f, 0.25f, 0, 0, 1, 0, 0, 1);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, usual);
    finish(c, "odd.viewport.past");
  }
  CASE("odd.viewport.noHeight") {
    VkCommandBuffer c = start();
    struct state q = plain(); q.viewport = (VkViewport){ 0, 16, 32, 0, 0, 1 };
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, pipe_make(&t, &q));
    quad(c, -1, -1, 1, 1, 0, 0, 1, 0, 0, 1);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, usual);
    finish(c, "odd.viewport.noHeight");
  }
  CASE("odd.push.beforePipeline") {
    VkCommandBuffer c = vkt_begin();
    begin_pass(c, &t, 1, 0); PUSH(c);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, usual);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, usual);
    vkCmdDraw(c, 6, 1, 0, 0);
    finish(c, "odd.push.beforePipeline");
  }
  CASE("odd.submit.twice") {
    VkCommandBuffer c = start(); PUSH(c); vkCmdDraw(c, 6, 1, 0, 0); vkCmdEndRenderPass(c);
    CHECK(vkEndCommandBuffer(c));
    VkSubmitInfo si = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &c };
    for (int i = 0; i < 2; i++) { CHECK(vkQueueSubmit(queue, 1, &si, 0)); CHECK(vkQueueWaitIdle(queue)); }
    report("odd.submit.twice", &t, 0);
  }
  CASE("odd.submit.destroyedAtOnce") {
    struct state q = plain();
    VkPipeline gone = pipe_make(&t, &q);
    struct buffer i = vkt_buffer(64, VK_BUFFER_USAGE_INDEX_BUFFER_BIT, HOST, 0);
    for (int k = 0; k < 6; k++) ((uint16_t *)i.map)[k] = (uint16_t)k;
    VkCommandBuffer c = start(); PUSH(c);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, gone);
    vkCmdBindIndexBuffer(c, i.b, 0, VK_INDEX_TYPE_UINT16); vkCmdDrawIndexed(c, 6, 1, 0, 0, 0);
    vkCmdEndRenderPass(c);
    CHECK(vkEndCommandBuffer(c));
    VkSubmitInfo si = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &c };
    CHECK(vkQueueSubmit(queue, 1, &si, 0));
    /* Not allowed of a valid program before the wait, and done by many at exit. */
    CHECK(vkQueueWaitIdle(queue));
    vkDestroyPipeline(device, gone, 0); vkDestroyBuffer(device, i.b, 0); vkFreeMemory(device, i.m, 0);
    report("odd.submit.destroyedAtOnce", &t, 0);
  }
  CASE("odd.many.draws") {
    VkCommandBuffer c = start();
    for (int i = 0; i < 4000; i++) quad(c, -1, -1, 0, 1, 0, 0, (i & 255) / 255.0f, 0.5f, 0.25f, 1);
    finish(c, "odd.many.draws");
  }
  CASE("odd.many.empty") {
    for (int i = 0; i < 200; i++) { VkCommandBuffer c = vkt_begin(); vkt_run(c); }
    VkSubmitInfo si = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO };
    CHECK(vkQueueSubmit(queue, 1, &si, 0)); CHECK(vkQueueSubmit(queue, 0, 0, 0));
    VkCommandBuffer c = start(); finish(c, "odd.many.empty");
  }
  CASE("odd.secondary.twice") {
    VkCommandBuffer sc;
    VkCommandBufferAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO, .commandPool = pool, .level = VK_COMMAND_BUFFER_LEVEL_SECONDARY, .commandBufferCount = 1 };
    CHECK(vkAllocateCommandBuffers(device, &ai, &sc));
    VkCommandBufferInheritanceInfo in = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_INHERITANCE_INFO, .renderPass = t.pass, .framebuffer = t.fb };
    VkCommandBufferBeginInfo bi = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO, .flags = VK_COMMAND_BUFFER_USAGE_RENDER_PASS_CONTINUE_BIT | VK_COMMAND_BUFFER_USAGE_SIMULTANEOUS_USE_BIT, .pInheritanceInfo = &in };
    CHECK(vkBeginCommandBuffer(sc, &bi));
    vkCmdBindPipeline(sc, VK_PIPELINE_BIND_POINT_GRAPHICS, usual);
    quad(sc, -1, -1, 0, 0, 0, 0, 0, 0, 1, 1);
    CHECK(vkEndCommandBuffer(sc));
    VkCommandBuffer c = vkt_begin();
    VkClearValue clear[2] = { { .color = { .float32 = { 0.2f, 0.4f, 0.6f, 0.8f } } }, { .depthStencil = { 1, 0 } } };
    VkRenderPassBeginInfo rb = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO, .renderPass = t.pass, .framebuffer = t.fb, .renderArea = { { 0, 0 }, { SIDE, SIDE } }, .clearValueCount = 2, .pClearValues = clear };
    vkCmdBeginRenderPass(c, &rb, VK_SUBPASS_CONTENTS_SECONDARY_COMMAND_BUFFERS);
    VkCommandBuffer both[2] = { sc, sc };
    vkCmdExecuteCommands(c, 2, both);
    vkCmdEndRenderPass(c);
    vkt_run(c);
    report("odd.secondary.twice", &t, 0);
  }
  CASE("odd.coverage.oneSample") {
    struct state q = plain(); q.coverage = 1;
    VkPipeline one = pipe_make(&t, &q);
    VkCommandBuffer c = start();
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, one);
    quad(c, -1, -1, 0, 0, 0, 0, 0, 1, 0, 1);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, usual);
    finish(c, "odd.coverage.oneSample");
  }
  CASE("odd.attachment.viewOfLayers") {
    struct target many = t;
    VkImageCreateInfo ic = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType = VK_IMAGE_TYPE_2D, .format = VK_FORMAT_R8G8B8A8_UNORM, .extent = { SIDE, SIDE, 1 },
      .mipLevels = 1, .arrayLayers = 3, .samples = 1, .usage = VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT };
    VkImage im; CHECK(vkCreateImage(device, &ic, 0, &im));
    VkMemoryRequirements mr; vkGetImageMemoryRequirements(device, im, &mr);
    VkMemoryAllocateInfo ma = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = mr.size, .memoryTypeIndex = vkt_type(mr.memoryTypeBits, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT) };
    VkDeviceMemory m; CHECK(vkAllocateMemory(device, &ma, 0, &m)); CHECK(vkBindImageMemory(device, im, m, 0));
    VkImageViewCreateInfo vc = { .sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO, .image = im, .viewType = VK_IMAGE_VIEW_TYPE_2D_ARRAY, .format = ic.format,
      .subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 3 } };
    VkImageView views[2] = { 0, t.dv }; CHECK(vkCreateImageView(device, &vc, 0, &views[0]));
    VkFramebufferCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO, .renderPass = t.pass, .attachmentCount = 2, .pAttachments = views, .width = SIDE, .height = SIDE, .layers = 1 };
    CHECK(vkCreateFramebuffer(device, &fc, 0, &many.fb));
    many.color[0] = im;
    VkCommandBuffer c = vkt_begin();
    begin_pass(c, &many, 1, 0);
    vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, usual);
    quad(c, -0.5f, -0.5f, 0.5f, 0.5f, 0, 0, 0, 1, 0, 1);
    vkCmdEndRenderPass(c);
    vkt_run(c);
    report("odd.attachment.viewOfLayers", &many, 0);
  }
  CASE("odd.after") { VkCommandBuffer c = start(); finish(c, "odd.after"); }
  return 0;
}
