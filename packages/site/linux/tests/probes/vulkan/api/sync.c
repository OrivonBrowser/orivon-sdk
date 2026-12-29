/* Fences, semaphores, events, occlusion queries and many threads that record at once. */
#include <pthread.h>
#include "vkq.h"
#include "shaders.h"
#include "gfx.h"

static VkFence fence_of(int signaled) {
  VkFenceCreateInfo i = { .sType = VK_STRUCTURE_TYPE_FENCE_CREATE_INFO, .flags = signaled ? VK_FENCE_CREATE_SIGNALED_BIT : 0 };
  VkFence f;
  OK(vkCreateFence(dev, &i, 0, &f));
  return f;
}
static VkResult submit(VkCommandBuffer c, VkFence f) {
  VkSubmitInfo s = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = c ? 1u : 0u, .pCommandBuffers = &c };
  return vkQueueSubmit(queue, 1, &s, f);
}
static VkCommandBuffer fill(Buf *b, uint32_t word) {
  VkCommandBuffer c = begin();
  vkCmdFillBuffer(c, b->b, 0, VK_WHOLE_SIZE, word);
  OK(vkEndCommandBuffer(c));
  return c;
}

static void fences(void) {
  VkFence a = fence_of(0), b = fence_of(1);
  check(vkGetFenceStatus(dev, a) == VK_NOT_READY && vkGetFenceStatus(dev, b) == VK_SUCCESS, "sync.fence-made", "status");
  check(vkWaitForFences(dev, 1, &a, 1, 0) == VK_TIMEOUT, "sync.fence-wait-0", "not a timeout");
  check(vkWaitForFences(dev, 1, &a, 1, 2000000) == VK_TIMEOUT, "sync.fence-wait-unsubmitted", "not a timeout");
  VkFence both[2] = { a, b };
  check(vkWaitForFences(dev, 2, both, 0, 0) == VK_SUCCESS && vkWaitForFences(dev, 2, both, 1, 0) == VK_TIMEOUT, "sync.fence-any-all", "wrong");
  vkResetFences(dev, 2, both);
  check(vkGetFenceStatus(dev, b) == VK_NOT_READY, "sync.fence-reset", "still signaled");
  OK(submit(0, a));
  check(vkWaitForFences(dev, 1, &a, 1, UINT64_MAX) == VK_SUCCESS, "sync.fence-empty-submit", "not signaled");
  /* Many submits in flight, each with a fence, waited for in the order backwards. */
  Buf big = buffer(1 << 20, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  VkFence many[64];
  VkCommandBuffer cs[64];
  for (int k = 0; k < 64; k++) { many[k] = fence_of(0); cs[k] = fill(&big, (uint32_t)k); OK(submit(cs[k], many[k])); }
  int good = 1;
  for (int k = 63; k >= 0; k--) good &= vkWaitForFences(dev, 1, &many[k], 1, UINT64_MAX) == VK_SUCCESS;
  check(good && ((uint32_t *)big.map)[0] == 63 && ((uint32_t *)big.map)[(1 << 18) - 1] == 63, "sync.64-submits", "last word %u", ((uint32_t *)big.map)[0]);
  /* Semaphores chained over three submits. */
  VkSemaphore s[2];
  VkSemaphoreCreateInfo si = { .sType = VK_STRUCTURE_TYPE_SEMAPHORE_CREATE_INFO };
  OK(vkCreateSemaphore(dev, &si, 0, &s[0]));
  OK(vkCreateSemaphore(dev, &si, 0, &s[1]));
  VkCommandBuffer c1 = fill(&big, 1), c2 = fill(&big, 2), c3 = fill(&big, 3);
  VkPipelineStageFlags stage = VK_PIPELINE_STAGE_ALL_COMMANDS_BIT;
  VkSubmitInfo chain[3] = {
    { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &c1, .signalSemaphoreCount = 1, .pSignalSemaphores = &s[0] },
    { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .waitSemaphoreCount = 1, .pWaitSemaphores = &s[0], .pWaitDstStageMask = &stage, .commandBufferCount = 1, .pCommandBuffers = &c2, .signalSemaphoreCount = 1, .pSignalSemaphores = &s[1] },
    { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .waitSemaphoreCount = 1, .pWaitSemaphores = &s[1], .pWaitDstStageMask = &stage, .commandBufferCount = 1, .pCommandBuffers = &c3 } };
  vkResetFences(dev, 1, &a);
  OK(vkQueueSubmit(queue, 3, chain, a));
  vkWaitForFences(dev, 1, &a, 1, UINT64_MAX);
  check(((uint32_t *)big.map)[100] == 3, "sync.semaphore-chain", "%u", ((uint32_t *)big.map)[100]);
  /* A secondary's work and two command buffers in one submit, in order. */
  VkCommandBuffer two[2] = { fill(&big, 4), fill(&big, 5) };
  VkSubmitInfo pair = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 2, .pCommandBuffers = two };
  OK(vkQueueSubmit(queue, 1, &pair, 0));
  vkQueueWaitIdle(queue);
  check(((uint32_t *)big.map)[0] == 5, "sync.submit-order", "%u", ((uint32_t *)big.map)[0]);
}

static void events(void) {
  VkEventCreateInfo i = { .sType = VK_STRUCTURE_TYPE_EVENT_CREATE_INFO };
  VkEvent e;
  OK(vkCreateEvent(dev, &i, 0, &e));
  check(vkGetEventStatus(dev, e) == VK_EVENT_RESET, "sync.event-made", "set");
  vkSetEvent(dev, e);
  check(vkGetEventStatus(dev, e) == VK_EVENT_SET, "sync.event-set", "not set");
  vkResetEvent(dev, e);
  check(vkGetEventStatus(dev, e) == VK_EVENT_RESET, "sync.event-reset", "set");
  VkCommandBuffer c = begin();
  vkCmdSetEvent(c, e, VK_PIPELINE_STAGE_ALL_COMMANDS_BIT);
  run(c);
  check(vkGetEventStatus(dev, e) == VK_EVENT_SET, "sync.event-set-by-commands", "not set once the submit is done");
  c = begin();
  vkCmdResetEvent(c, e, VK_PIPELINE_STAGE_ALL_COMMANDS_BIT);
  run(c);
  check(vkGetEventStatus(dev, e) == VK_EVENT_RESET, "sync.event-reset-by-commands", "still set");
}

static void queries(void) {
  VkQueryPoolCreateInfo i = { .sType = VK_STRUCTURE_TYPE_QUERY_POOL_CREATE_INFO, .queryType = VK_QUERY_TYPE_OCCLUSION, .queryCount = 4 };
  VkQueryPool q;
  OK(vkCreateQueryPool(dev, &i, 0, &q));
  Image target = image(VK_FORMAT_R8G8B8A8_UNORM, 16, 16, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT, VK_IMAGE_TILING_OPTIMAL);
  VkImageView v = view(&target, 1);
  VkCommandBuffer c = begin();
  vkCmdResetQueryPool(c, q, 0, 4);
  run(c);
  VkAttachmentDescription a = { .format = target.format, .samples = 1, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_STORE, .finalLayout = VK_IMAGE_LAYOUT_GENERAL };
  VkAttachmentReference ref = { 0, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL };
  VkSubpassDescription sub = { .colorAttachmentCount = 1, .pColorAttachments = &ref };
  VkRenderPassCreateInfo ri = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO, .attachmentCount = 1, .pAttachments = &a, .subpassCount = 1, .pSubpasses = &sub };
  VkRenderPass rp;
  OK(vkCreateRenderPass(dev, &ri, 0, &rp));
  VkFramebufferCreateInfo fi = { .sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO, .renderPass = rp, .attachmentCount = 1, .pAttachments = &v, .width = 16, .height = 16, .layers = 1 };
  VkFramebuffer fb;
  OK(vkCreateFramebuffer(dev, &fi, 0, &fb));
  /* Query 0 has a draw in it, query 1 none; 2 is reset and never ended. */
  VkPipelineLayoutCreateInfo pi = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO };
  VkPipelineLayout pl;
  OK(vkCreatePipelineLayout(dev, &pi, 0, &pl));
  VkShaderModule vs = shader(spv_tri, sizeof spv_tri);
  VkPipelineShaderStageCreateInfo st = { .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage = VK_SHADER_STAGE_VERTEX_BIT, .module = vs, .pName = "main" };
  VkPipelineVertexInputStateCreateInfo vi = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO };
  VkPipelineInputAssemblyStateCreateInfo ia = { .sType = VK_STRUCTURE_TYPE_PIPELINE_INPUT_ASSEMBLY_STATE_CREATE_INFO, .topology = VK_PRIMITIVE_TOPOLOGY_TRIANGLE_LIST };
  VkViewport vpt = { 0, 0, 16, 16, 0, 1 };
  VkRect2D sc = { { 0, 0 }, { 16, 16 } };
  VkPipelineViewportStateCreateInfo vp = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VIEWPORT_STATE_CREATE_INFO, .viewportCount = 1, .pViewports = &vpt, .scissorCount = 1, .pScissors = &sc };
  VkPipelineRasterizationStateCreateInfo rs = { .sType = VK_STRUCTURE_TYPE_PIPELINE_RASTERIZATION_STATE_CREATE_INFO, .lineWidth = 1 };
  VkPipelineMultisampleStateCreateInfo ms = { .sType = VK_STRUCTURE_TYPE_PIPELINE_MULTISAMPLE_STATE_CREATE_INFO, .rasterizationSamples = 1 };
  VkPipelineColorBlendAttachmentState ba = { .colorWriteMask = 15 };
  VkPipelineColorBlendStateCreateInfo cb = { .sType = VK_STRUCTURE_TYPE_PIPELINE_COLOR_BLEND_STATE_CREATE_INFO, .attachmentCount = 1, .pAttachments = &ba };
  VkGraphicsPipelineCreateInfo gi = { .sType = VK_STRUCTURE_TYPE_GRAPHICS_PIPELINE_CREATE_INFO, .stageCount = 1, .pStages = &st, .pVertexInputState = &vi, .pInputAssemblyState = &ia,
    .pViewportState = &vp, .pRasterizationState = &rs, .pMultisampleState = &ms, .pColorBlendState = &cb, .layout = pl, .renderPass = rp };
  VkPipeline p;
  OK(vkCreateGraphicsPipelines(dev, 0, 1, &gi, 0, &p));
  Buf copy = buffer(4 * 24, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  memset(copy.map, 0x55, copy.size);
  VkClearValue clear = { 0 };
  c = begin();
  vkCmdResetQueryPool(c, q, 0, 4);
  VkRenderPassBeginInfo bi = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO, .renderPass = rp, .framebuffer = fb, .renderArea = sc, .clearValueCount = 1, .pClearValues = &clear };
  vkCmdBeginRenderPass(c, &bi, VK_SUBPASS_CONTENTS_INLINE);
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, p);
  vkCmdBeginQuery(c, q, 0, 0);
  vkCmdDraw(c, 3, 1, 0, 0);
  vkCmdEndQuery(c, q, 0);
  vkCmdBeginQuery(c, q, 1, 0);
  vkCmdEndQuery(c, q, 1);
  vkCmdEndRenderPass(c);
  vkCmdCopyQueryPoolResults(c, q, 0, 3, copy.b, 0, 24, VK_QUERY_RESULT_64_BIT | VK_QUERY_RESULT_WITH_AVAILABILITY_BIT);
  run(c);
  uint64_t got[8] = { 9, 9, 9, 9, 9, 9, 9, 9 };
  VkResult r = vkGetQueryPoolResults(dev, q, 0, 2, sizeof got, got, 16, VK_QUERY_RESULT_64_BIT | VK_QUERY_RESULT_WITH_AVAILABILITY_BIT | VK_QUERY_RESULT_WAIT_BIT);
  check(!r && got[0] != 0 && got[1] == 1 && got[2] == 0 && got[3] == 1, "sync.occlusion", "result %d: %llu %llu, %llu %llu", r,
        (unsigned long long)got[0], (unsigned long long)got[1], (unsigned long long)got[2], (unsigned long long)got[3]);
  uint32_t small[4] = { 7, 7, 7, 7 };
  r = vkGetQueryPoolResults(dev, q, 2, 1, sizeof small, small, 8, VK_QUERY_RESULT_WITH_AVAILABILITY_BIT);
  check(r == VK_NOT_READY && small[1] == 0 && small[0] == 7, "sync.query-never-ended", "result %d value %u availability %u", r, small[0], small[1]);
  const uint64_t *m = copy.map;
  check(m[0] != 0 && m[1] == 1 && m[3] == 0 && m[4] == 1 && m[2] == 0x5555555555555555ull, "sync.query-copy", "%llu %llu gap %llx, %llu %llu",
        (unsigned long long)m[0], (unsigned long long)m[1], (unsigned long long)m[2], (unsigned long long)m[3], (unsigned long long)m[4]);
  check(m[7] == 0, "sync.query-copy-unavailable", "availability %llu of a query never ended", (unsigned long long)m[7]);
}

static void *record(void *arg) {
  uint32_t word = (uint32_t)(uintptr_t)arg;
  VkCommandPoolCreateInfo pi = { .sType = VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO };
  VkCommandPool mine;
  if (vkCreateCommandPool(dev, &pi, 0, &mine)) return "pool";
  Buf b = buffer(4096, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  VkFence f = fence_of(0);
  static pthread_mutex_t queue_lock = PTHREAD_MUTEX_INITIALIZER; /* the queue is the program's to guard */
  for (int k = 0; k < 40; k++) {
    VkCommandBufferAllocateInfo a = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO, .commandPool = mine, .commandBufferCount = 1 };
    VkCommandBuffer c;
    if (vkAllocateCommandBuffers(dev, &a, &c)) return "allocate";
    VkCommandBufferBeginInfo bi = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO };
    vkBeginCommandBuffer(c, &bi);
    vkCmdFillBuffer(c, b.b, 0, VK_WHOLE_SIZE, word * 1000 + (uint32_t)k);
    vkEndCommandBuffer(c);
    pthread_mutex_lock(&queue_lock);
    VkResult r = submit(c, f);
    pthread_mutex_unlock(&queue_lock);
    if (r || vkWaitForFences(dev, 1, &f, 1, UINT64_MAX)) return "submit";
    vkResetFences(dev, 1, &f);
    if (((uint32_t *)b.map)[500] != word * 1000 + (uint32_t)k) return "wrong word";
    vkFreeCommandBuffers(dev, mine, 1, &c);
  }
  vkDestroyCommandPool(dev, mine, 0);
  return 0;
}

int main(void) {
  setup();
  printf("# %s\n", props.deviceName);
  fences();
  events();
  queries();
  pthread_t t[6];
  for (int k = 0; k < 6; k++) pthread_create(&t[k], 0, record, (void *)(uintptr_t)(k + 1));
  const char *why = 0;
  for (int k = 0; k < 6; k++) { void *r; pthread_join(t[k], &r); if (r) why = r; }
  check(!why, "sync.threads", "%s", why ? why : "");
  return done();
}
