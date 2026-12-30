// Runs shaders from a list and prints what each wrote, so that the same list on Linux and in a tab can be
// compared word for word. A line of the list:
//   comp <name> <file.spv> [id=value ...]
//   draw <name> <vert.spv> <frag.spv> [id=value ...]
//   draw0 <name> <vert.spv> <frag.spv>: the same, from vertex and instance 0
//   points <name> <vert.spv> <frag.spv>: the same, as points
// Set 0: 0 input words, 1 output words, 2 uniform words, 3 a 8x8 sampler2D with 4 levels, 4 an r32ui image
// 8x8, 5 words for atomics, 6 sampler2DArray (3 layers), 7 samplerCube,
// 8 a usampler2D with the texels of 3's first level. 64 bytes of push constants.
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <vulkan/vulkan.h>

#define CHECK(x) do { VkResult r_ = (x); if (r_) { fprintf(stderr, "%s:%d: %s = %d\n", __FILE__, __LINE__, #x, r_); exit(1); } } while (0)
#define WORDS 1024
#define SIZE 64

static VkDevice device;
static VkQueue queue;
static VkCommandPool pool;
static VkPhysicalDeviceMemoryProperties memories;

static uint32_t type_of(uint32_t bits, VkMemoryPropertyFlags want) {
  for (uint32_t i = 0; i < memories.memoryTypeCount; i++)
    if ((bits & (1u << i)) && (memories.memoryTypes[i].propertyFlags & want) == want) return i;
  fprintf(stderr, "no memory type\n");
  exit(1);
}

struct buffer { VkBuffer b; uint32_t *map; };
static struct buffer buffer(size_t size, VkBufferUsageFlags usage) {
  struct buffer out;
  VkBufferCreateInfo bc = { .sType = VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO, .size = size, .usage = usage };
  CHECK(vkCreateBuffer(device, &bc, 0, &out.b));
  VkMemoryRequirements r;
  vkGetBufferMemoryRequirements(device, out.b, &r);
  VkMemoryAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = r.size,
    .memoryTypeIndex = type_of(r.memoryTypeBits, VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT | VK_MEMORY_PROPERTY_HOST_COHERENT_BIT) };
  VkDeviceMemory m;
  CHECK(vkAllocateMemory(device, &ai, 0, &m));
  CHECK(vkBindBufferMemory(device, out.b, m, 0));
  CHECK(vkMapMemory(device, m, 0, VK_WHOLE_SIZE, 0, (void **)&out.map));
  return out;
}

struct image { VkImage i; VkImageView v; };
static struct image image(VkFormat format, uint32_t side, uint32_t mips, uint32_t layers, VkImageViewType view, VkImageUsageFlags usage) {
  struct image out;
  VkImageCreateInfo ic = { .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType = VK_IMAGE_TYPE_2D, .format = format, .extent = { side, side, 1 },
    .mipLevels = mips, .arrayLayers = layers, .samples = 1, .tiling = VK_IMAGE_TILING_OPTIMAL, .usage = usage,
    .flags = view == VK_IMAGE_VIEW_TYPE_CUBE ? VK_IMAGE_CREATE_CUBE_COMPATIBLE_BIT : 0 };
  CHECK(vkCreateImage(device, &ic, 0, &out.i));
  VkMemoryRequirements r;
  vkGetImageMemoryRequirements(device, out.i, &r);
  VkMemoryAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, .allocationSize = r.size, .memoryTypeIndex = type_of(r.memoryTypeBits, VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT) };
  VkDeviceMemory m;
  CHECK(vkAllocateMemory(device, &ai, 0, &m));
  CHECK(vkBindImageMemory(device, out.i, m, 0));
  VkImageViewCreateInfo vc = { .sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO, .image = out.i, .viewType = view, .format = format,
    .subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0, mips, 0, layers } };
  CHECK(vkCreateImageView(device, &vc, 0, &out.v));
  return out;
}

static VkCommandBuffer begin(void) {
  VkCommandBuffer c;
  VkCommandBufferAllocateInfo ai = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO, .commandPool = pool, .commandBufferCount = 1 };
  CHECK(vkAllocateCommandBuffers(device, &ai, &c));
  VkCommandBufferBeginInfo bi = { .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO };
  CHECK(vkBeginCommandBuffer(c, &bi));
  return c;
}
static VkResult run(VkCommandBuffer c) {
  CHECK(vkEndCommandBuffer(c));
  VkFence f;
  VkFenceCreateInfo fc = { .sType = VK_STRUCTURE_TYPE_FENCE_CREATE_INFO };
  CHECK(vkCreateFence(device, &fc, 0, &f));
  VkSubmitInfo si = { .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO, .commandBufferCount = 1, .pCommandBuffers = &c };
  VkResult r = vkQueueSubmit(queue, 1, &si, f);
  if (!r) r = vkWaitForFences(device, 1, &f, VK_TRUE, 30000000000ull);
  vkDestroyFence(device, f, 0);
  vkFreeCommandBuffers(device, pool, 1, &c);
  return r;
}
static void barrier(VkCommandBuffer c, VkImage i, VkImageLayout from, VkImageLayout to) {
  VkImageMemoryBarrier b = { .sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER, .srcAccessMask = VK_ACCESS_MEMORY_WRITE_BIT,
    .dstAccessMask = VK_ACCESS_MEMORY_READ_BIT | VK_ACCESS_MEMORY_WRITE_BIT, .oldLayout = from, .newLayout = to,
    .srcQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED, .dstQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED, .image = i,
    .subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0, VK_REMAINING_MIP_LEVELS, 0, VK_REMAINING_ARRAY_LAYERS } };
  vkCmdPipelineBarrier(c, VK_PIPELINE_STAGE_ALL_COMMANDS_BIT, VK_PIPELINE_STAGE_ALL_COMMANDS_BIT, 0, 0, 0, 0, 0, 1, &b);
}

static VkShaderModule shader(const char *path) {
  FILE *f = fopen(path, "rb");
  if (!f) { fprintf(stderr, "no file %s\n", path); exit(1); }
  fseek(f, 0, SEEK_END);
  long n = ftell(f);
  rewind(f);
  uint32_t *code = malloc(n);
  if (fread(code, 1, n, f) != (size_t)n) exit(1);
  fclose(f);
  VkShaderModuleCreateInfo c = { .sType = VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO, .codeSize = n, .pCode = code };
  VkShaderModule m;
  CHECK(vkCreateShaderModule(device, &c, 0, &m));
  free(code);
  return m;
}

int main(int argc, char **argv) {
  if (argc < 2) return 64;
  VkInstance instance;
  VkApplicationInfo app = { .sType = VK_STRUCTURE_TYPE_APPLICATION_INFO, .apiVersion = VK_API_VERSION_1_1 };
  VkInstanceCreateInfo ic = { .sType = VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO, .pApplicationInfo = &app };
  CHECK(vkCreateInstance(&ic, 0, &instance));
  VkPhysicalDevice gpu;
  uint32_t count = 1;
  vkEnumeratePhysicalDevices(instance, &count, &gpu);
  if (!count) { fprintf(stderr, "no physical device\n"); return 1; }
  vkGetPhysicalDeviceMemoryProperties(gpu, &memories);
  float one = 1;
  VkDeviceQueueCreateInfo qc = { .sType = VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO, .queueCount = 1, .pQueuePriorities = &one };
  VkPhysicalDeviceFeatures can;
  vkGetPhysicalDeviceFeatures(gpu, &can);
  VkDeviceCreateInfo dc = { .sType = VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO, .queueCreateInfoCount = 1, .pQueueCreateInfos = &qc, .pEnabledFeatures = &can };
  CHECK(vkCreateDevice(gpu, &dc, 0, &device));
  vkGetDeviceQueue(device, 0, 0, &queue);
  VkCommandPoolCreateInfo pc = { .sType = VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO, .flags = VK_COMMAND_POOL_CREATE_RESET_COMMAND_BUFFER_BIT };
  CHECK(vkCreateCommandPool(device, &pc, 0, &pool));

  struct buffer in = buffer(WORDS * 4, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT);
  struct buffer out = buffer(WORDS * 4, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT);
  struct buffer uni = buffer(WORDS * 4, VK_BUFFER_USAGE_UNIFORM_BUFFER_BIT);
  struct buffer atom = buffer(WORDS * 4, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT);
  struct buffer stage = buffer(64 * 64 * 4 * 8, VK_BUFFER_USAGE_TRANSFER_SRC_BIT | VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  VkImageUsageFlags texture = VK_IMAGE_USAGE_SAMPLED_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT;
  struct image t2 = image(VK_FORMAT_R8G8B8A8_UNORM, 8, 4, 1, VK_IMAGE_VIEW_TYPE_2D, texture);
  struct image st = image(VK_FORMAT_R32_UINT, 8, 1, 1, VK_IMAGE_VIEW_TYPE_2D, VK_IMAGE_USAGE_STORAGE_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT);
  struct image ta = image(VK_FORMAT_R8G8B8A8_UNORM, 8, 1, 3, VK_IMAGE_VIEW_TYPE_2D_ARRAY, texture);
  struct image tc = image(VK_FORMAT_R8G8B8A8_UNORM, 8, 1, 6, VK_IMAGE_VIEW_TYPE_CUBE, texture);
  struct image tu = image(VK_FORMAT_R8G8B8A8_UINT, 8, 1, 1, VK_IMAGE_VIEW_TYPE_2D, texture);
  struct image color = image(VK_FORMAT_R8G8B8A8_UNORM, SIZE, 1, 1, VK_IMAGE_VIEW_TYPE_2D, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT);

  // Texels that say where they are: level, layer, x, y.
  uint8_t *bytes = (uint8_t *)stage.map;
  size_t at = 0;
  VkBufferImageCopy copies[4 + 3 + 6 + 1];
  int n = 0;
  struct image *which[4 + 3 + 6 + 1];
  for (int k = 0; k < 14; k++) {
    struct image *to = k < 4 ? &t2 : k < 7 ? &ta : k < 13 ? &tc : &tu;
    uint32_t level = k < 4 ? k : 0, layer = k < 4 || k == 13 ? 0 : k < 7 ? k - 4 : k - 7, side = 8 >> level;
    copies[n] = (VkBufferImageCopy){ .bufferOffset = at, .imageSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, level, layer, 1 }, .imageExtent = { side, side, 1 } };
    which[n++] = to;
    for (uint32_t y = 0; y < side; y++)
      for (uint32_t x = 0; x < side; x++, at += 4) {
        bytes[at] = x * 30 + 5; bytes[at + 1] = y * 30 + 7; bytes[at + 2] = level * 60 + layer * 30 + 11; bytes[at + 3] = 200 + x;
      }
  }
  VkCommandBuffer c = begin();
  struct image *all[] = { &t2, &ta, &tc, &tu };
  for (int i = 0; i < 4; i++) barrier(c, all[i]->i, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL);
  for (int i = 0; i < n; i++) vkCmdCopyBufferToImage(c, stage.b, which[i]->i, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, 1, &copies[i]);
  for (int i = 0; i < 4; i++) barrier(c, all[i]->i, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL);
  barrier(c, st.i, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_GENERAL);
  CHECK(run(c));

  VkSampler sampler;
  VkSamplerCreateInfo sc = { .sType = VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO, .magFilter = VK_FILTER_NEAREST, .minFilter = VK_FILTER_NEAREST,
    .mipmapMode = VK_SAMPLER_MIPMAP_MODE_NEAREST, .maxLod = 8 };
  CHECK(vkCreateSampler(device, &sc, 0, &sampler));
  VkDescriptorType types[9] = { VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER,
    VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, VK_DESCRIPTOR_TYPE_STORAGE_IMAGE, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER,
    VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER };
  VkDescriptorSetLayoutBinding bindings[9];
  for (int i = 0; i < 9; i++) bindings[i] = (VkDescriptorSetLayoutBinding){ i, types[i], 1, VK_SHADER_STAGE_ALL, 0 };
  VkDescriptorSetLayoutCreateInfo dlc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, .bindingCount = 9, .pBindings = bindings };
  VkDescriptorSetLayout set_layout;
  CHECK(vkCreateDescriptorSetLayout(device, &dlc, 0, &set_layout));
  VkPushConstantRange push = { VK_SHADER_STAGE_ALL, 0, 64 };
  VkPipelineLayoutCreateInfo lc = { .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO, .setLayoutCount = 1, .pSetLayouts = &set_layout, .pushConstantRangeCount = 1, .pPushConstantRanges = &push };
  VkPipelineLayout layout;
  CHECK(vkCreatePipelineLayout(device, &lc, 0, &layout));
  VkDescriptorPoolSize sizes[] = { { VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 3 }, { VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER, 1 }, { VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 4 }, { VK_DESCRIPTOR_TYPE_STORAGE_IMAGE, 1 } };
  VkDescriptorPoolCreateInfo dpc = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO, .maxSets = 1, .poolSizeCount = 4, .pPoolSizes = sizes };
  VkDescriptorPool dp;
  CHECK(vkCreateDescriptorPool(device, &dpc, 0, &dp));
  VkDescriptorSetAllocateInfo dai = { .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, .descriptorPool = dp, .descriptorSetCount = 1, .pSetLayouts = &set_layout };
  VkDescriptorSet set;
  CHECK(vkAllocateDescriptorSets(device, &dai, &set));
  struct buffer *bufs[9] = { &in, &out, &uni, 0, 0, &atom, 0, 0, 0 };
  VkImageView views[9] = { 0, 0, 0, t2.v, st.v, 0, ta.v, tc.v, tu.v };
  for (int i = 0; i < 9; i++) {
    VkDescriptorBufferInfo bi = { bufs[i] ? bufs[i]->b : 0, 0, VK_WHOLE_SIZE };
    VkDescriptorImageInfo ii = { sampler, views[i], i == 4 ? VK_IMAGE_LAYOUT_GENERAL : VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL };
    VkWriteDescriptorSet w = { .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = set, .dstBinding = i, .descriptorCount = 1, .descriptorType = types[i],
      .pBufferInfo = bufs[i] ? &bi : 0, .pImageInfo = bufs[i] ? 0 : &ii };
    vkUpdateDescriptorSets(device, 1, &w, 0, 0);
  }

  VkAttachmentDescription attachment = { .format = VK_FORMAT_R8G8B8A8_UNORM, .samples = 1, .loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp = VK_ATTACHMENT_STORE_OP_STORE,
    .finalLayout = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL };
  VkAttachmentReference ref = { 0, VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL };
  VkSubpassDescription sub = { .pipelineBindPoint = VK_PIPELINE_BIND_POINT_GRAPHICS, .colorAttachmentCount = 1, .pColorAttachments = &ref };
  VkRenderPassCreateInfo rpc = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO, .attachmentCount = 1, .pAttachments = &attachment, .subpassCount = 1, .pSubpasses = &sub };
  VkRenderPass pass;
  CHECK(vkCreateRenderPass(device, &rpc, 0, &pass));
  VkFramebufferCreateInfo fbc = { .sType = VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO, .renderPass = pass, .attachmentCount = 1, .pAttachments = &color.v, .width = SIZE, .height = SIZE, .layers = 1 };
  VkFramebuffer fb;
  CHECK(vkCreateFramebuffer(device, &fbc, 0, &fb));

  FILE *list = fopen(argv[1], "r");
  if (!list) { fprintf(stderr, "no list\n"); return 1; }
  char dir[512] = ".", line[1024];
  if (strrchr(argv[1], '/')) snprintf(dir, sizeof dir, "%.*s", (int)(strrchr(argv[1], '/') - argv[1]), argv[1]);
  while (fgets(line, sizeof line, list)) {
    char *word[32];
    int words = 0;
    for (char *w = strtok(line, " \n"); w && words < 32; w = strtok(0, " \n")) word[words++] = w;
    if (words < 3) continue;
    int points = !strcmp(word[0], "points"), based = !strcmp(word[0], "draw0"), draw = points || based || !strcmp(word[0], "draw");
    char path[2][700];
    VkShaderModule m[2];
    for (int i = 0; i < 1 + draw; i++) { snprintf(path[i], sizeof path[i], "%s/%s", dir, word[2 + i]); m[i] = shader(path[i]); }
    VkSpecializationMapEntry entries[16];
    uint32_t values[16], specs = 0;
    for (int i = 3 + draw; i < words && specs < 16; i++, specs++) {
      unsigned id, value;
      if (sscanf(word[i], "%u=%u", &id, &value) != 2) break;
      entries[specs] = (VkSpecializationMapEntry){ id, specs * 4, 4 };
      values[specs] = value;
    }
    VkSpecializationInfo spec = { specs, entries, specs * 4, values };
    for (uint32_t i = 0; i < WORDS; i++) {
      in.map[i] = i * 2654435761u >> (i % 7);
      ((float *)uni.map)[i] = i * 3 + 1; // normal floats: a card may flush the others
      atom.map[i] = 100;
      out.map[i] = 0xdeadbeef;
    }
    in.map[0] = 0; in.map[1] = 1; in.map[2] = 2; in.map[3] = 3; in.map[4] = 4; in.map[5] = 5; in.map[6] = 6; in.map[7] = 7;
    VkPipeline pipeline = 0;
    VkResult r;
    VkPipelineShaderStageCreateInfo stages[2];
    for (int i = 0; i < 2; i++)
      stages[i] = (VkPipelineShaderStageCreateInfo){ .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO,
        .stage = !draw ? VK_SHADER_STAGE_COMPUTE_BIT : i ? VK_SHADER_STAGE_FRAGMENT_BIT : VK_SHADER_STAGE_VERTEX_BIT, .module = m[draw ? i : 0], .pName = "main", .pSpecializationInfo = &spec };
    if (!draw) {
      VkComputePipelineCreateInfo cp = { .sType = VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO, .stage = stages[0], .layout = layout };
      r = vkCreateComputePipelines(device, 0, 1, &cp, 0, &pipeline);
    } else {
      VkPipelineVertexInputStateCreateInfo vi = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO };
      VkPipelineInputAssemblyStateCreateInfo ia = { .sType = VK_STRUCTURE_TYPE_PIPELINE_INPUT_ASSEMBLY_STATE_CREATE_INFO,
        .topology = points ? VK_PRIMITIVE_TOPOLOGY_POINT_LIST : VK_PRIMITIVE_TOPOLOGY_TRIANGLE_LIST };
      VkViewport viewport = { 0, 0, SIZE, SIZE, 0, 1 };
      VkRect2D scissor = { { 0, 0 }, { SIZE, SIZE } };
      VkPipelineViewportStateCreateInfo vp = { .sType = VK_STRUCTURE_TYPE_PIPELINE_VIEWPORT_STATE_CREATE_INFO, .viewportCount = 1, .pViewports = &viewport, .scissorCount = 1, .pScissors = &scissor };
      VkPipelineRasterizationStateCreateInfo rs = { .sType = VK_STRUCTURE_TYPE_PIPELINE_RASTERIZATION_STATE_CREATE_INFO, .lineWidth = 1 };
      VkPipelineMultisampleStateCreateInfo ms = { .sType = VK_STRUCTURE_TYPE_PIPELINE_MULTISAMPLE_STATE_CREATE_INFO, .rasterizationSamples = 1 };
      VkPipelineColorBlendAttachmentState blend = { .colorWriteMask = 15 };
      VkPipelineColorBlendStateCreateInfo cb = { .sType = VK_STRUCTURE_TYPE_PIPELINE_COLOR_BLEND_STATE_CREATE_INFO, .attachmentCount = 1, .pAttachments = &blend };
      VkGraphicsPipelineCreateInfo gp = { .sType = VK_STRUCTURE_TYPE_GRAPHICS_PIPELINE_CREATE_INFO, .stageCount = 2, .pStages = stages, .pVertexInputState = &vi,
        .pInputAssemblyState = &ia, .pViewportState = &vp, .pRasterizationState = &rs, .pMultisampleState = &ms, .pColorBlendState = &cb, .layout = layout, .renderPass = pass };
      r = vkCreateGraphicsPipelines(device, 0, 1, &gp, 0, &pipeline);
    }
    if (r || !pipeline) { fprintf(stderr, "case %s: pipeline refused %d\n", word[1], r); continue; }
    c = begin();
    VkClearColorValue zero = { .uint32 = { 5, 0, 0, 0 } };
    VkImageSubresourceRange whole = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 1 };
    vkCmdClearColorImage(c, st.i, VK_IMAGE_LAYOUT_GENERAL, &zero, 1, &whole);
    barrier(c, st.i, VK_IMAGE_LAYOUT_GENERAL, VK_IMAGE_LAYOUT_GENERAL);
    VkPipelineBindPoint point = draw ? VK_PIPELINE_BIND_POINT_GRAPHICS : VK_PIPELINE_BIND_POINT_COMPUTE;
    if (draw) {
      VkClearValue clear = { .color = { .float32 = { 0.25f, 0.5f, 0.75f, 1 } } };
      VkRenderPassBeginInfo rb = { .sType = VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO, .renderPass = pass, .framebuffer = fb, .renderArea = { { 0, 0 }, { SIZE, SIZE } }, .clearValueCount = 1, .pClearValues = &clear };
      vkCmdBeginRenderPass(c, &rb, VK_SUBPASS_CONTENTS_INLINE);
    }
    vkCmdBindPipeline(c, point, pipeline);
    vkCmdBindDescriptorSets(c, point, layout, 0, 1, &set, 0, 0);
    uint32_t constants[16];
    for (int i = 0; i < 16; i++) constants[i] = i * 11 + 2;
    vkCmdPushConstants(c, layout, VK_SHADER_STAGE_ALL, 0, 64, constants);
    if (draw) {
      if (based) vkCmdDraw(c, 3, 2, 0, 0);
      else vkCmdDraw(c, points ? 64 : 3, points ? 1 : 2, 3, 1);
      vkCmdEndRenderPass(c);
      VkBufferImageCopy region = { .imageSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, .imageExtent = { SIZE, SIZE, 1 } };
      vkCmdCopyImageToBuffer(c, color.i, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL, stage.b, 1, &region);
    } else {
      vkCmdDispatch(c, 1, 1, 1);
    }
    VkMemoryBarrier mb = { .sType = VK_STRUCTURE_TYPE_MEMORY_BARRIER, .srcAccessMask = VK_ACCESS_MEMORY_WRITE_BIT, .dstAccessMask = VK_ACCESS_HOST_READ_BIT };
    vkCmdPipelineBarrier(c, VK_PIPELINE_STAGE_ALL_COMMANDS_BIT, VK_PIPELINE_STAGE_HOST_BIT, 0, 1, &mb, 0, 0, 0, 0);
    r = run(c);
    if (r) { fprintf(stderr, "case %s: submit failed %d\n", word[1], r); return 2; }
    uint32_t last = WORDS;
    while (last && out.map[last - 1] == 0xdeadbeef) last--;
    fprintf(stderr, "case %s:", word[1]);
    for (uint32_t i = 0; i < last; i++) fprintf(stderr, " %x", out.map[i]);
    if (atom.map[0] != 100 || atom.map[1] != 100) {
      fprintf(stderr, " atoms");
      for (int i = 0; i < 16; i++) fprintf(stderr, " %x", atom.map[i]);
    }
    if (draw) {
      // 64 pixels on a grid, each a word.
      fprintf(stderr, " pixels");
      for (int y = 4; y < SIZE; y += 8)
        for (int x = 4; x < SIZE; x += 8) fprintf(stderr, " %x", stage.map[y * SIZE + x]);
    }
    fprintf(stderr, "\n");
    vkDestroyPipeline(device, pipeline, 0);
  }
  fprintf(stderr, "runner done\n");
  return 0;
}
