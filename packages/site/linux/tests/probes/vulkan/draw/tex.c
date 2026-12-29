// Samplers, image views and textures: every address mode, filter, border colour, swizzle, LOD setting and compare
// operation, each drawn over the whole target from a small texture whose texels are all different.
#include "lib.h"

#define TW 4u
static VkPipelineLayout tl;
static VkDescriptorSetLayout dl;
static VkDescriptorPool dp;
static struct target one;
static VkPipeline pipes[8];
/* Which sampler of t.frag.in a binding is: the shader built for it. */
static const int KIND_OF[9] = { 0, 1, 2, 3, 4, 5, 6, 0, 7 };

struct tex { VkImage i; VkImageView v; };
static struct tex texture(VkImageType type, VkImageViewType view, VkFormat format, uint32_t w, uint32_t h, uint32_t depth, uint32_t mips, uint32_t layers, VkImageCreateFlags flags, VkComponentMapping map) {
  struct tex t;
  VkImageCreateInfo ic = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .flags = flags, .imageType = type, .format = format, .extent = { w, h, depth }, .mipLevels = mips, .arrayLayers = layers, .samples = 1,
    .usage = VK_IMAGE_USAGE_TRANSFER_DST_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT | VK_IMAGE_USAGE_SAMPLED_BIT };
  CHECK(vkCreateImage(device, &ic, 0, &t.i));
  VkMemoryRequirements r;
  vkGetImageMemoryRequirements(device, t.i, &r);
  VkDeviceMemory m;
  VkMemoryAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = r.size, .memoryTypeIndex = vkt_type(r.memoryTypeBits, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT) };
  CHECK(vkAllocateMemory(device, &ai, 0, &m));
  CHECK(vkBindImageMemory(device, t.i, m, 0));
  VkImageViewCreateInfo vc = { .sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO, .image = t.i, .viewType = view, .format = format, .components = map,
    .subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0, mips, 0, layers } };
  CHECK(vkCreateImageView(device, &vc, 0, &t.v));
  return t;
}
/* For a float format, the bytes of a texel: 2 or 4 a channel, one or four channels; values from 0 to 1. */
static uint32_t float_bytes, float_channel, float_channels;
static void float_texel(uint8_t *at, uint32_t bytes, uint32_t x, uint32_t y, uint32_t m) {
  float v[4] = { x * 0.25f + 0.1f, y * 0.25f + 0.05f * m, 1.0f - x * 0.2f, 1.0f - y * 0.15f };
  for (uint32_t k = 0; k < float_channels; k++) {
    if (float_channel == 4) { memcpy(at + k * 4, &v[k], 4); continue; }
    union { float f; uint32_t u; } b = { v[k] };
    uint16_t h = v[k] == 0 ? 0 : (uint16_t)((((b.u >> 23) - 112) << 10) | ((b.u >> 13) & 0x3ff));
    memcpy(at + k * 2, &h, 2);
  }
  (void)bytes;
}
/* Every mip and layer (and 3D slice) filled with its own colours. */
static void fill(struct tex t, uint32_t w, uint32_t h, uint32_t depth, uint32_t mips, uint32_t layers) {
  struct buffer b = vkt_buffer(1 << 16, VK_BUFFER_USAGE_TRANSFER_SRC_BIT, HOST, 0);
  uint8_t *p = b.map;
  VkBufferImageCopy regions[128];
  uint32_t n = 0, at = 0;
  for (uint32_t m = 0; m < mips; m++) {
    uint32_t mw = w >> m ? w >> m : 1, mh = h >> m ? h >> m : 1, md = depth >> m ? depth >> m : 1;
    for (uint32_t l = 0; l < layers; l++, n++) {
      regions[n] = (VkBufferImageCopy){ .bufferOffset = at, .imageSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, m, l, 1 }, .imageExtent = { mw, mh, md } };
      for (uint32_t z = 0; z < md; z++) for (uint32_t y = 0; y < mh; y++) for (uint32_t x = 0; x < mw; x++, at += 4) {
        if (float_bytes) { float_texel(p + at * float_bytes / 4, float_bytes, x, y, m); continue; }
        p[at] = (uint8_t)(x * 60 + 20 + l * 37 + z * 11); p[at + 1] = (uint8_t)(y * 60 + 30 + m * 70); p[at + 2] = (uint8_t)(200 - x * 30 - y * 17 - m * 40 - l * 23); p[at + 3] = (uint8_t)(255 - (x + y) * 25);
      }
    }
  }
  VkCommandBuffer c = vkt_begin();
  VkImageMemoryBarrier br = { .sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER, .oldLayout = VK_IMAGE_LAYOUT_UNDEFINED, .newLayout = VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, .image = t.i,
    .srcQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED, .dstQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED, .subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0, mips, 0, layers } };
  vkCmdPipelineBarrier(c, VK_PIPELINE_STAGE_TOP_OF_PIPE_BIT, VK_PIPELINE_STAGE_TRANSFER_BIT, 0, 0, 0, 0, 0, 1, &br);
  vkCmdCopyBufferToImage(c, b.b, t.i, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, n, regions);
  br.oldLayout = VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL; br.newLayout = VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL;
  br.srcAccessMask = VK_ACCESS_TRANSFER_WRITE_BIT; br.dstAccessMask = VK_ACCESS_SHADER_READ_BIT;
  vkCmdPipelineBarrier(c, VK_PIPELINE_STAGE_TRANSFER_BIT, VK_PIPELINE_STAGE_FRAGMENT_SHADER_BIT, 0, 0, 0, 0, 0, 1, &br);
  vkt_run(c);
  vkDestroyBuffer(device, b.b, 0);
  vkFreeMemory(device, b.m, 0);
}
static VkSamplerCreateInfo sampler_info(void) {
  VkSamplerCreateInfo s = { .sType = VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO, .magFilter = VK_FILTER_NEAREST, .minFilter = VK_FILTER_NEAREST, .mipmapMode = VK_SAMPLER_MIPMAP_MODE_NEAREST,
    .addressModeU = VK_SAMPLER_ADDRESS_MODE_REPEAT, .addressModeV = VK_SAMPLER_ADDRESS_MODE_REPEAT, .addressModeW = VK_SAMPLER_ADDRESS_MODE_REPEAT, .maxLod = 16 };
  return s;
}
struct tpush { float scale[4], extra[4]; int mode[4]; };
static void draw(const char *name, uint32_t binding, struct tex t, const VkSamplerCreateInfo *si, struct tpush push, VkSampler immutable) {
  if (!started(name)) return;
  VkSampler s = immutable;
  if (!s) { if (vkCreateSampler(device, si, 0, &s)) { printf("case %s refused\n", name); return; } }
  VkDescriptorSet set;
  VkDescriptorSetAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = dp, .descriptorSetCount = 1, .pSetLayouts = &dl };
  CHECK(vkAllocateDescriptorSets(device, &ai, &set));
  VkDescriptorImageInfo ii = { s, t.v, VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL };
  VkWriteDescriptorSet w = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = set, .dstBinding = binding % 8, .descriptorCount = 1, .descriptorType = VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, .pImageInfo = &ii };
  vkUpdateDescriptorSets(device, 1, &w, 0, 0);
  VkCommandBuffer c = vkt_begin();
  begin_pass(c, &one, 1, 0);
  if (!pipes[KIND_OF[binding]]) { printf("case %s refused\n", name); return; }
  if (binding == 8) w.dstBinding = 0, vkUpdateDescriptorSets(device, 1, &w, 0, 0); /* 8: binding 0 under the gather shader */
  vkCmdBindPipeline(c, VK_PIPELINE_BIND_POINT_GRAPHICS, pipes[KIND_OF[binding]]);
  vkCmdBindDescriptorSets(c, VK_PIPELINE_BIND_POINT_GRAPHICS, tl, 0, 1, &set, 0, 0);
  vkCmdPushConstants(c, tl, VK_SHADER_STAGE_FRAGMENT_BIT, 0, sizeof push, &push);
  vkCmdDraw(c, 3, 1, 0, 0);
  vkCmdEndRenderPass(c);
  vkt_run(c);
  report(name, &one, 0);
  vkResetDescriptorPool(device, dp, 0);
  if (!immutable) vkDestroySampler(device, s, 0);
}
static struct tpush pushed(float scale, float offset, float extra, int mode, int sub) {
  struct tpush p = { { scale, scale, offset, offset }, { extra, extra, 0, 0 }, { mode, sub, 0, 0 } };
  return p;
}

static void setup(void) {
  VkDescriptorSetLayoutBinding b[8];
  for (int i = 0; i < 8; i++) b[i] = (VkDescriptorSetLayoutBinding){ i, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 1, VK_SHADER_STAGE_FRAGMENT_BIT, 0 };
  VkDescriptorSetLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = 8, .pBindings = b };
  CHECK(vkCreateDescriptorSetLayout(device, &lc, 0, &dl));
  VkDescriptorPoolSize size = { VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 64 };
  VkDescriptorPoolCreateInfo pc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 8, .poolSizeCount = 1, .pPoolSizes = &size };
  CHECK(vkCreateDescriptorPool(device, &pc, 0, &dp));
  VkPushConstantRange range = { VK_SHADER_STAGE_FRAGMENT_BIT, 0, sizeof(struct tpush) };
  VkPipelineLayoutCreateInfo pl = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &dl, .pushConstantRangeCount = 1, .pPushConstantRanges = &range };
  CHECK(vkCreatePipelineLayout(device, &pl, 0, &tl));
  one = target_make(1, 1);
  const VkShaderModule fs[8] = { MODULE(t0_frag), MODULE(t1_frag), MODULE(t2_frag), MODULE(t3_frag), MODULE(t4_frag), MODULE(t5_frag), MODULE(t6_frag), MODULE(t7_frag) };
  VkPipelineLayout keep = layout;
  layout = tl;
  for (int k = 0; k < 8; k++) { struct state s = plain(); s.vs = MODULE(t_vert); s.fs = fs[k]; pipes[k] = pipe_make(&one, &s); }
  layout = keep;
}

static const VkComponentMapping ID = { 0, 0, 0, 0 };

int main(int argc, char **argv) {
  if (argc > 1) only = argv[1];
  base_setup();
  setup();
  struct tex t2 = texture(VK_IMAGE_TYPE_2D, VK_IMAGE_VIEW_TYPE_2D, VK_FORMAT_R8G8B8A8_UNORM, TW, TW, 1, 3, 1, 0, ID);
  fill(t2, TW, TW, 1, 3, 1);
  char id[96];
  static const char *const MODES[] = { "REPEAT", "MIRRORED_REPEAT", "CLAMP_TO_EDGE", "CLAMP_TO_BORDER", "MIRROR_CLAMP_TO_EDGE" };
  for (int m = 0; m < 5; m++) for (int linear = 0; linear < 2; linear++) {
    VkSamplerCreateInfo s = sampler_info();
    s.addressModeU = s.addressModeV = m; s.magFilter = s.minFilter = linear;
    snprintf(id, sizeof id, "sampler.address.%s.%s", MODES[m], linear ? "LINEAR" : "NEAREST");
    draw(id, 0, t2, &s, pushed(3.0f, -1.0f, 0, 1, 0), 0);
  }
  static const char *const BORDERS[] = { "FLOAT_TRANSPARENT_BLACK", "INT_TRANSPARENT_BLACK", "FLOAT_OPAQUE_BLACK", "INT_OPAQUE_BLACK", "FLOAT_OPAQUE_WHITE", "INT_OPAQUE_WHITE" };
  for (int b = 0; b < 6; b += 2) for (int linear = 0; linear < 2; linear++) {
    VkSamplerCreateInfo s = sampler_info();
    s.addressModeU = s.addressModeV = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_BORDER; s.borderColor = b; s.magFilter = s.minFilter = linear;
    snprintf(id, sizeof id, "sampler.border.%s.%s", BORDERS[b], linear ? "LINEAR" : "NEAREST");
    draw(id, 0, t2, &s, pushed(3.0f, -1.0f, 0, 1, 0), 0);
  }
  for (int mip = 0; mip < 2; mip++) for (int lin = 0; lin < 2; lin++) for (int l = 0; l < 4; l++) {
    VkSamplerCreateInfo s = sampler_info();
    s.mipmapMode = mip; s.minFilter = s.magFilter = lin;
    float lods[] = { 0, 0.4f, 1.3f, 5 };
    snprintf(id, sizeof id, "sampler.lod.mip%d.filter%d.%d", mip, lin, l);
    draw(id, 0, t2, &s, pushed(1, 0, lods[l], 1, 0), 0);
  }
  struct { const char *name; float bias, min, max; } lodc[] = { { "bias1", 1, 0, 16 }, { "bias-3", -3, 0, 16 }, { "min1", 0, 1, 16 }, { "max0", 0, 0, 0 }, { "min.gt", 0, 1.5f, 1.5f } };
  for (int i = 0; i < 5; i++) {
    VkSamplerCreateInfo s = sampler_info(); s.mipLodBias = lodc[i].bias; s.minLod = lodc[i].min; s.maxLod = lodc[i].max;
    snprintf(id, sizeof id, "sampler.clamp.%s", lodc[i].name);
    draw(id, 0, t2, &s, pushed(4, 0, 0, 0, 0), 0);
  }
  { VkSamplerCreateInfo s = sampler_info(); draw("sampler.implicit", 0, t2, &s, pushed(4, 0, 0, 0, 0), 0); draw("shader.bias", 0, t2, &s, pushed(2, 0, 1.0f, 0, 0), 0); draw("shader.grad", 0, t2, &s, pushed(1, 0, 0.5f, 11, 0), 0); }
  { VkSamplerCreateInfo s = sampler_info(); s.anisotropyEnable = 1; s.maxAnisotropy = 16; s.magFilter = s.minFilter = VK_FILTER_LINEAR; s.mipmapMode = VK_SAMPLER_MIPMAP_MODE_LINEAR; draw("sampler.anisotropy", 0, t2, &s, pushed(1, 0, 0, 0, 0), 0); }
  { VkSamplerCreateInfo s = sampler_info(); s.anisotropyEnable = 1; s.maxAnisotropy = 4; draw("sampler.anisotropy.nearest", 0, t2, &s, pushed(1, 0, 0, 0, 0), 0); }
  { VkSamplerCreateInfo s = sampler_info(); s.unnormalizedCoordinates = 1; s.addressModeU = s.addressModeV = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE; s.maxLod = 0; draw("sampler.unnormalized", 0, t2, &s, pushed(TW, 0, 0, 1, 0), 0); }
  static const char *const SWZ[] = { "IDENTITY", "ZERO", "ONE", "R", "G", "B", "A" };
  for (int comp = 0; comp < 4; comp++) for (int v = 1; v < 7; v++) {
    VkComponentMapping m = { 0, 0, 0, 0 };
    ((VkComponentSwizzle *)&m)[comp] = v;
    struct tex sw = texture(VK_IMAGE_TYPE_2D, VK_IMAGE_VIEW_TYPE_2D, VK_FORMAT_R8G8B8A8_UNORM, TW, TW, 1, 1, 1, 0, m);
    snprintf(id, sizeof id, "swizzle.%c.%s", "rgba"[comp], SWZ[v]);
    if (!wanted(id)) continue;
    fill(sw, TW, TW, 1, 1, 1);
    VkSamplerCreateInfo s = sampler_info();
    draw(id, 0, sw, &s, pushed(1, 0, 0, 1, 0), 0);
  }
  {
    VkComponentMapping m = { VK_COMPONENT_SWIZZLE_B, VK_COMPONENT_SWIZZLE_R, VK_COMPONENT_SWIZZLE_A, VK_COMPONENT_SWIZZLE_G };
    struct tex sw = texture(VK_IMAGE_TYPE_2D, VK_IMAGE_VIEW_TYPE_2D, VK_FORMAT_R8G8B8A8_UNORM, TW, TW, 1, 1, 1, 0, m);
    fill(sw, TW, TW, 1, 1, 1);
    VkSamplerCreateInfo s = sampler_info();
    draw("swizzle.gather", 8, sw, &s, pushed(1, 0.1f, 0, 8, 0), 0);
    draw("swizzle.fetch", 0, sw, &s, pushed(1, 0, 0, 9, 0), 0);
    s.addressModeU = s.addressModeV = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_BORDER; s.borderColor = VK_BORDER_COLOR_FLOAT_OPAQUE_BLACK;
    draw("swizzle.border", 0, sw, &s, pushed(3, -1, 0, 1, 0), 0);
  }
  {
    VkSamplerCreateInfo s = sampler_info();
    for (int g = 0; g < 4; g++) { snprintf(id, sizeof id, "shader.gather.%d", g); draw(id, 8, t2, &s, pushed(1, 0.1f, 0, 8, g), 0); }
    draw("shader.gatherOffset.0", 8, t2, &s, pushed(1, 0.1f, 0, 12, 0), 0);
    draw("shader.gatherOffset.1", 8, t2, &s, pushed(1, 0.1f, 0, 12, 1), 0);
    draw("shader.textureOffset", 0, t2, &s, pushed(1, 0, 0, 13, 0), 0);
    draw("shader.textureProj", 0, t2, &s, pushed(1, 0, 0, 15, 0), 0);
    draw("shader.fetch.0", 0, t2, &s, pushed(1, 0, 0, 9, 0), 0);
    draw("shader.fetch.1", 0, t2, &s, pushed(0.49f, 0, 1, 9, 0), 0);
    draw("shader.textureSize", 0, t2, &s, pushed(1, 0, 0, 10, 0), 0);
  }
  { struct tex a = texture(VK_IMAGE_TYPE_2D, VK_IMAGE_VIEW_TYPE_2D_ARRAY, VK_FORMAT_R8G8B8A8_UNORM, TW, TW, 1, 1, 3, 0, ID); fill(a, TW, TW, 1, 1, 3);
    VkSamplerCreateInfo s = sampler_info();
    float layers[] = { 0, 1.4f, 2, 7 };
    for (int l = 0; l < 4; l++) { snprintf(id, sizeof id, "view.2DArray.%d", l); draw(id, 1, a, &s, pushed(1, 0, layers[l], 2, 0), 0); } }
  { struct tex a = texture(VK_IMAGE_TYPE_2D, VK_IMAGE_VIEW_TYPE_CUBE, VK_FORMAT_R8G8B8A8_UNORM, TW, TW, 1, 1, 6, VK_IMAGE_CREATE_CUBE_COMPATIBLE_BIT, ID); fill(a, TW, TW, 1, 1, 6);
    VkSamplerCreateInfo s = sampler_info();
    for (int f = 0; f < 6; f++) { snprintf(id, sizeof id, "view.cube.face%d", f); draw(id, 2, a, &s, pushed(0.9f, 0.05f, 0, 3, f), 0); } }
  { struct tex a = texture(VK_IMAGE_TYPE_2D, VK_IMAGE_VIEW_TYPE_CUBE_ARRAY, VK_FORMAT_R8G8B8A8_UNORM, TW, TW, 1, 1, 12, VK_IMAGE_CREATE_CUBE_COMPATIBLE_BIT, ID); fill(a, TW, TW, 1, 1, 12);
    VkSamplerCreateInfo s = sampler_info(); draw("view.cubeArray.1", 6, a, &s, pushed(0.9f, 0.05f, 1, 7, 0), 0); }
  { struct tex a = texture(VK_IMAGE_TYPE_3D, VK_IMAGE_VIEW_TYPE_3D, VK_FORMAT_R8G8B8A8_UNORM, TW, TW, 4, 1, 1, 0, ID); fill(a, TW, TW, 4, 1, 1);
    VkSamplerCreateInfo s = sampler_info(); s.addressModeW = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE;
    draw("view.3D", 3, a, &s, pushed(1, 0, 0.6f, 4, 0), 0); s.magFilter = s.minFilter = VK_FILTER_LINEAR; draw("view.3D.linear", 3, a, &s, pushed(1, 0, 0.5f, 4, 0), 0); }
  { struct tex a = texture(VK_IMAGE_TYPE_1D, VK_IMAGE_VIEW_TYPE_1D, VK_FORMAT_R8G8B8A8_UNORM, TW, 1, 1, 1, 1, 0, ID); fill(a, TW, 1, 1, 1, 1);
    VkSamplerCreateInfo s = sampler_info(); draw("view.1D", 5, a, &s, pushed(1, 0, 0, 6, 0), 0); }
  static const struct { const char *name; VkFormat f; } FORMATS[] = { { "R8_UNORM", VK_FORMAT_R8_UNORM }, { "R8G8_UNORM", VK_FORMAT_R8G8_UNORM }, { "R8G8B8A8_SRGB", VK_FORMAT_R8G8B8A8_SRGB },
    { "B8G8R8A8_UNORM", VK_FORMAT_B8G8R8A8_UNORM }, { "B8G8R8A8_SRGB", VK_FORMAT_B8G8R8A8_SRGB }, { "R8G8B8A8_SNORM", VK_FORMAT_R8G8B8A8_SNORM }, { "A8B8G8R8_UNORM_PACK32", VK_FORMAT_A8B8G8R8_UNORM_PACK32 },
    { "A2B10G10R10_UNORM_PACK32", VK_FORMAT_A2B10G10R10_UNORM_PACK32 }, { "B10G11R11_UFLOAT_PACK32", VK_FORMAT_B10G11R11_UFLOAT_PACK32 }, { "E5B9G9R9_UFLOAT_PACK32", VK_FORMAT_E5B9G9R9_UFLOAT_PACK32 },
    { "R16G16B16A16_SFLOAT", VK_FORMAT_R16G16B16A16_SFLOAT }, { "R32G32B32A32_SFLOAT", VK_FORMAT_R32G32B32A32_SFLOAT }, { "R16_SFLOAT", VK_FORMAT_R16_SFLOAT }, { "R32_SFLOAT", VK_FORMAT_R32_SFLOAT } };
  for (unsigned f = 0; f < COUNT(FORMATS); f++) {
    snprintf(id, sizeof id, "format.sampled.%s", FORMATS[f].name);
    if (!wanted(id)) continue;
    VkFormatProperties fp; vkGetPhysicalDeviceFormatProperties(gpu, FORMATS[f].f, &fp);
    if (!(fp.optimalTilingFeatures & VK_FORMAT_FEATURE_SAMPLED_IMAGE_BIT)) { printf("case %s absent\n", id); continue; }
    struct tex a = texture(VK_IMAGE_TYPE_2D, VK_IMAGE_VIEW_TYPE_2D, FORMATS[f].f, TW, TW, 1, 1, 1, 0, ID);
    VkFormat ff = FORMATS[f].f;
    float_channel = ff == VK_FORMAT_R16G16B16A16_SFLOAT || ff == VK_FORMAT_R16_SFLOAT ? 2 : 4;
    float_channels = ff == VK_FORMAT_R16G16B16A16_SFLOAT || ff == VK_FORMAT_R32G32B32A32_SFLOAT ? 4 : 1;
    float_bytes = ff == VK_FORMAT_R16G16B16A16_SFLOAT || ff == VK_FORMAT_R32G32B32A32_SFLOAT || ff == VK_FORMAT_R16_SFLOAT || ff == VK_FORMAT_R32_SFLOAT ? float_channel * float_channels : 0;
    fill(a, TW, TW, 1, 1, 1); /* the bytes mean what the format says they do */
    float_bytes = 0;
    VkSamplerCreateInfo s = sampler_info(); if (fp.optimalTilingFeatures & VK_FORMAT_FEATURE_SAMPLED_IMAGE_FILTER_LINEAR_BIT) s.magFilter = s.minFilter = VK_FILTER_LINEAR;
    draw(id, 0, a, &s, pushed(1, 0, 0, 1, 0), 0);
  }
  printf("end\n");
  return 0;
}
