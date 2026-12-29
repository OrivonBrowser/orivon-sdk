// Textured cubes: depth test, a uniform buffer, push constants, a specialization constant, a texture
// uploaded from a staging buffer with mipmaps made by blits, indexed draws and several frames.
#include "vkt.h"
#include "draw.h"
#include "shaders.h"

static void mat_mul(float *o, const float *a, const float *b) {
  float r[16];
  for (int c = 0; c < 4; c++)
    for (int w = 0; w < 4; w++) r[c * 4 + w] = a[w] * b[c * 4] + a[4 + w] * b[c * 4 + 1] + a[8 + w] * b[c * 4 + 2] + a[12 + w] * b[c * 4 + 3];
  memcpy(o, r, sizeof r);
}

int main(int argc, char **argv) {
  int frames = argc > 1 ? atoi(argv[1]) : 3;
  vkt_open(0, 0);
  struct pass p = vkt_pass(320, 240, 1);

  float vertex[24][5];
  uint16_t index[36];
  for (int face = 0; face < 6; face++) {
    int axis = face / 2, u = (axis + 1) % 3, v = (axis + 2) % 3, sign = face & 1 ? 1 : -1;
    static const int corner[4][2] = { { -1, -1 }, { 1, -1 }, { 1, 1 }, { -1, 1 } };
    for (int k = 0; k < 4; k++) {
      float *o = vertex[face * 4 + k];
      o[axis] = (float)sign;
      o[u] = (float)corner[k][0];
      o[v] = (float)(corner[k][1] * sign);
      o[3] = (corner[k][0] + 1) / 2.0f;
      o[4] = (corner[k][1] + 1) / 2.0f;
    }
    static const int order[6] = { 0, 1, 2, 0, 2, 3 };
    for (int k = 0; k < 6; k++) index[face * 6 + k] = (uint16_t)(face * 4 + order[k]);
  }
  struct buffer vb = vkt_buffer(sizeof vertex, VK_BUFFER_USAGE_VERTEX_BUFFER_BIT, HOST, vertex);
  struct buffer ib = vkt_buffer(sizeof index, VK_BUFFER_USAGE_INDEX_BUFFER_BIT, HOST, index);

  // A 64 by 64 checkerboard, with its mipmaps.
  static uint32_t texels[64 * 64];
  for (int y = 0; y < 64; y++)
    for (int x = 0; x < 64; x++) texels[y * 64 + x] = (x / 8 + y / 8) & 1 ? 0xff20c0ffu : 0xffffffffu;
  struct buffer staging = vkt_buffer(sizeof texels, VK_BUFFER_USAGE_TRANSFER_SRC_BIT, HOST, texels);
  struct image tex = vkt_image(VK_FORMAT_R8G8B8A8_UNORM, 64, 64, 7, VK_IMAGE_USAGE_TRANSFER_SRC_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT | VK_IMAGE_USAGE_SAMPLED_BIT, VK_IMAGE_ASPECT_COLOR_BIT);
  VkCommandBuffer c = vkt_begin();
  vkt_layout(c, tex.i, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL);
  VkBufferImageCopy region = { .imageSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, .imageExtent = { 64, 64, 1 } };
  vkCmdCopyBufferToImage(c, staging.b, tex.i, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, 1, &region);
  for (int m = 1; m < 7; m++) {
    VkImageBlit blit = { .srcSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, (uint32_t)m - 1, 0, 1 }, .srcOffsets = { { 0, 0, 0 }, { 64 >> (m - 1), 64 >> (m - 1), 1 } },
      .dstSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, (uint32_t)m, 0, 1 }, .dstOffsets = { { 0, 0, 0 }, { 64 >> m, 64 >> m, 1 } } };
    vkCmdBlitImage(c, tex.i, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL, tex.i, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, 1, &blit, VK_FILTER_LINEAR);
  }
  vkt_layout(c, tex.i, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL);
  vkt_run(c);
  VkSampler sampler;
  VkSamplerCreateInfo sc = { .sType = VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO, .magFilter = VK_FILTER_LINEAR, .minFilter = VK_FILTER_LINEAR, .mipmapMode = VK_SAMPLER_MIPMAP_MODE_LINEAR, .maxLod = 7 };
  CHECK(vkCreateSampler(device, &sc, 0, &sampler));

  VkDescriptorSetLayoutBinding bindings[2] = {
    { 0, VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER_DYNAMIC, 1, VK_SHADER_STAGE_VERTEX_BIT, 0 },
    { 1, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 1, VK_SHADER_STAGE_FRAGMENT_BIT, 0 } };
  VkDescriptorSetLayoutCreateInfo dlc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = 2, .pBindings = bindings };
  VkDescriptorSetLayout set_layout;
  CHECK(vkCreateDescriptorSetLayout(device, &dlc, 0, &set_layout));
  VkPushConstantRange push = { VK_SHADER_STAGE_VERTEX_BIT, 0, 20 };
  VkPipelineLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &set_layout, .pushConstantRangeCount = 1, .pPushConstantRanges = &push };
  VkPipelineLayout layout;
  CHECK(vkCreatePipelineLayout(device, &lc, 0, &layout));

  // Two cubes' matrices in one uniform buffer, chosen by a dynamic offset.
  struct ubo { float mvp[16], tint[4]; char pad[256 - 80]; };
  struct buffer ub = vkt_buffer(2 * sizeof(struct ubo), VK_BUFFER_USAGE_UNIFORM_BUFFER_BIT, HOST, 0);
  VkDescriptorPoolSize sizes[2] = { { VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER_DYNAMIC, 1 }, { VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 1 } };
  VkDescriptorPoolCreateInfo dpc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 1, .poolSizeCount = 2, .pPoolSizes = sizes };
  VkDescriptorPool dp;
  CHECK(vkCreateDescriptorPool(device, &dpc, 0, &dp));
  VkDescriptorSetAllocateInfo dai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = dp, .descriptorSetCount = 1, .pSetLayouts = &set_layout };
  VkDescriptorSet set;
  CHECK(vkAllocateDescriptorSets(device, &dai, &set));
  VkDescriptorBufferInfo bi = { ub.b, 0, 80 };
  VkDescriptorImageInfo ii = { sampler, tex.v, VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL };
  VkWriteDescriptorSet writes[2] = {
    { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = set, .dstBinding = 0, .descriptorCount = 1, .descriptorType = VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER_DYNAMIC, .pBufferInfo = &bi },
    { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = set, .dstBinding = 1, .descriptorCount = 1, .descriptorType = VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, .pImageInfo = &ii } };
  vkUpdateDescriptorSets(device, 2, writes, 0, 0);

  VkVertexInputBindingDescription vbd = { 0, 20, VK_VERTEX_INPUT_RATE_VERTEX };
  VkVertexInputAttributeDescription attributes[2] = { { 0, 0, VK_FORMAT_R32G32B32_SFLOAT, 0 }, { 1, 0, VK_FORMAT_R32G32_SFLOAT, 12 } };
  VkPipelineVertexInputStateCreateInfo input = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO,
    .vertexBindingDescriptionCount = 1, .pVertexBindingDescriptions = &vbd, .vertexAttributeDescriptionCount = 2, .pVertexAttributeDescriptions = attributes };
  float gain = 1;
  VkSpecializationMapEntry entry = { 3, 0, 4 };
  VkSpecializationInfo spec = { 1, &entry, sizeof gain, &gain };
  VkPipeline pipeline = vkt_pipeline(p.pass, layout, vkt_shader(lit_vert_spv, sizeof lit_vert_spv), vkt_shader(lit_frag_spv, sizeof lit_frag_spv), &spec, &input, VK_CULL_MODE_BACK_BIT, 1, 0);

  VkCommandBuffer cb;
  VkCommandBufferAllocateInfo cai = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO, .commandPool = pool, .commandBufferCount = 1 };
  CHECK(vkAllocateCommandBuffers(device, &cai, &cb));
  VkFence fence;
  VkFenceCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FENCE_CREATE_INFO };
  CHECK(vkCreateFence(device, &fc, 0, &fence));
  for (int frame = 0; frame < frames; frame++) {
    struct ubo *u = ub.map;
    for (int k = 0; k < 2; k++) {
      float a = 0.6f + 0.02f * frame + k, f = 2.0f;
      float proj[16] = { f * 0.75f, 0, 0, 0, 0, -f, 0, 0, 0, 0, -1.1f, -1, 0, 0, -1.1f, 0 };
      float move[16] = { 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, k ? 1.4f : -1.4f, 0, -6, 1 };
      float ry[16] = { cosf(a), 0, -sinf(a), 0, 0, 1, 0, 0, sinf(a), 0, cosf(a), 0, 0, 0, 0, 1 };
      float rx[16] = { 1, 0, 0, 0, 0, cosf(a), sinf(a), 0, 0, -sinf(a), cosf(a), 0, 0, 0, 0, 1 };
      mat_mul(u[k].mvp, proj, move);
      mat_mul(u[k].mvp, u[k].mvp, rx);
      mat_mul(u[k].mvp, u[k].mvp, ry);
      float tint[4] = { 1, k ? 0.6f : 1, k ? 0.6f : 1, 1 };
      memcpy(u[k].tint, tint, sizeof tint);
    }
    VkCommandBufferBeginInfo begin = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO };
    CHECK(vkBeginCommandBuffer(cb, &begin));
    vkt_render(cb, &p);
    vkCmdBindPipeline(cb, VK_PIPELINE_BIND_POINT_GRAPHICS, pipeline);
    VkDeviceSize zero = 0;
    vkCmdBindVertexBuffers(cb, 0, 1, &vb.b, &zero);
    vkCmdBindIndexBuffer(cb, ib.b, 0, VK_INDEX_TYPE_UINT16);
    for (int k = 0; k < 2; k++) {
      uint32_t offset = (uint32_t)(k * sizeof(struct ubo));
      vkCmdBindDescriptorSets(cb, VK_PIPELINE_BIND_POINT_GRAPHICS, layout, 0, 1, &set, 1, &offset);
      float constants[5] = { 0, k ? 0.3f : -0.3f, 0, 0, k ? 0.8f : 1.0f };
      vkCmdPushConstants(cb, layout, VK_SHADER_STAGE_VERTEX_BIT, 0, sizeof constants, constants);
      vkCmdDrawIndexed(cb, 36, 1, 0, 0, 0);
    }
    vkCmdEndRenderPass(cb);
    CHECK(vkEndCommandBuffer(cb));
    VkSubmitInfo si = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &cb };
    CHECK(vkQueueSubmit(queue, 1, &si, fence));
    CHECK(vkWaitForFences(device, 1, &fence, VK_TRUE, 10000000000ull));
    CHECK(vkResetFences(device, 1, &fence));
  }
  vkt_picture("cube", p.color.i, 320, 240);
  fprintf(stderr, "done: %d frames\n", frames);
  return 0;
}
