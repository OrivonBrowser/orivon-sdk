/* SDL 3's GPU API with arguments that mean something: every binding, copy, draw and dispatch, judged by the pixels
 * and numbers read back. */
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <stdio.h>
#include "shaders.h"
#define OUT(id, ...) do { printf("CHK %s ", id); printf(__VA_ARGS__); printf("\n"); fflush(stdout); } while (0)
static SDL_GPUDevice *dev;
static SDL_GPUBuffer *buffer(SDL_GPUBufferUsageFlags use, Uint32 size) {
  SDL_GPUBufferCreateInfo i = { .usage = use, .size = size }; return SDL_CreateGPUBuffer(dev, &i);
}
static SDL_GPUTexture *texture(SDL_GPUTextureUsageFlags use, int w, int h, int levels) {
  SDL_GPUTextureCreateInfo i = { .type = SDL_GPU_TEXTURETYPE_2D, .format = SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM, .usage = use,
    .width = w, .height = h, .layer_count_or_depth = 1, .num_levels = levels };
  return SDL_CreateGPUTexture(dev, &i);
}
static SDL_GPUTransferBuffer *transfer(SDL_GPUTransferBufferUsage use, Uint32 size) {
  SDL_GPUTransferBufferCreateInfo i = { .usage = use, .size = size }; return SDL_CreateGPUTransferBuffer(dev, &i);
}
static void fill(SDL_GPUTransferBuffer *t, const void *data, Uint32 size) {
  void *at = SDL_MapGPUTransferBuffer(dev, t, false); SDL_memcpy(at, data, size); SDL_UnmapGPUTransferBuffer(dev, t);
}
static SDL_GPUShader *shader(const Uint32 *code, size_t size, SDL_GPUShaderStage stage) {
  SDL_GPUShaderCreateInfo i = { .code = (const Uint8 *)code, .code_size = size, .entrypoint = "main", .format = SDL_GPU_SHADERFORMAT_SPIRV,
    .stage = stage, .num_samplers = 1, .num_storage_textures = 1, .num_storage_buffers = 1, .num_uniform_buffers = 1 };
  return SDL_CreateGPUShader(dev, &i);
}
int main(int argc, char **argv) {
  if (!SDL_Init(SDL_INIT_VIDEO)) { OUT("init", "failed %s", SDL_GetError()); return 1; }
  dev = SDL_CreateGPUDevice(SDL_GPU_SHADERFORMAT_SPIRV, true, NULL);
  if (!dev) { OUT("device", "none %s", SDL_GetError()); return 1; }
  SDL_Window *win = SDL_CreateWindow("gpu", 160, 120, 0);
  OUT("claim", "%d", SDL_ClaimWindowForGPUDevice(dev, win));
  SDL_SetGPUBufferName(dev, NULL, "x");
  /* a quad of four corners and six indices, a triangle of six vertices for the indirect draw */
  static const float corners[] = { -.5f,-.5f, .5f,-.5f, .5f,.5f, -.5f,.5f };
  static const Uint16 index[] = { 0, 1, 2, 0, 2, 3 };
  static const float half[4] = { .5f, .25f, 1.f, 1.f };
  static const Uint32 numbers[16] = { 1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16 };
  static const Uint32 indirect[] = { 6, 1, 0, 0, 0,   4, 1, 0, 0,   2, 1, 1 };  /* indexed, plain, dispatch */
  Uint8 white[4 * 4 * 4]; SDL_memset(white, 255, sizeof white);
  Uint8 grid[4 * 4 * 4]; for (int i = 0; i < 64; i++) grid[i] = (i % 4 == 3) ? 255 : (Uint8)(i * 3);
  SDL_GPUBuffer *vb = buffer(SDL_GPU_BUFFERUSAGE_VERTEX, sizeof corners), *ib = buffer(SDL_GPU_BUFFERUSAGE_INDEX, sizeof index);
  SDL_GPUBuffer *ind = buffer(SDL_GPU_BUFFERUSAGE_INDIRECT, sizeof indirect);
  SDL_GPUBuffer *sb = buffer(SDL_GPU_BUFFERUSAGE_GRAPHICS_STORAGE_READ | SDL_GPU_BUFFERUSAGE_COMPUTE_STORAGE_READ, sizeof half);
  SDL_GPUBuffer *ro = buffer(SDL_GPU_BUFFERUSAGE_COMPUTE_STORAGE_READ, sizeof numbers);
  SDL_GPUBuffer *rw = buffer(SDL_GPU_BUFFERUSAGE_COMPUTE_STORAGE_WRITE, sizeof numbers);
  SDL_GPUBuffer *copied = buffer(SDL_GPU_BUFFERUSAGE_VERTEX, sizeof numbers);
  SDL_SetGPUBufferName(dev, vb, "corners");
  SDL_GPUTexture *plain = texture(SDL_GPU_TEXTUREUSAGE_SAMPLER, 1, 1, 1);
  SDL_GPUTexture *stored = texture(SDL_GPU_TEXTUREUSAGE_GRAPHICS_STORAGE_READ | SDL_GPU_TEXTUREUSAGE_COMPUTE_STORAGE_READ, 1, 1, 1);
  SDL_GPUTexture *a = texture(SDL_GPU_TEXTUREUSAGE_SAMPLER, 4, 4, 1), *b = texture(SDL_GPU_TEXTUREUSAGE_SAMPLER, 4, 4, 1);
  SDL_GPUTexture *mips = texture(SDL_GPU_TEXTUREUSAGE_SAMPLER | SDL_GPU_TEXTUREUSAGE_COLOR_TARGET, 4, 4, 3);
  SDL_GPUTexture *big = texture(SDL_GPU_TEXTUREUSAGE_SAMPLER | SDL_GPU_TEXTUREUSAGE_COLOR_TARGET, 8, 8, 1);
  SDL_GPUTexture *target = texture(SDL_GPU_TEXTUREUSAGE_COLOR_TARGET | SDL_GPU_TEXTUREUSAGE_SAMPLER, 16, 16, 1);
  SDL_GPUTexture *made = texture(SDL_GPU_TEXTUREUSAGE_COMPUTE_STORAGE_WRITE | SDL_GPU_TEXTUREUSAGE_SAMPLER, 4, 4, 1);
  SDL_SetGPUTextureName(dev, a, "grid");
  SDL_GPUSamplerCreateInfo si = { 0 }; SDL_GPUSampler *sampler = SDL_CreateGPUSampler(dev, &si);
  SDL_GPUTransferBuffer *up = transfer(SDL_GPU_TRANSFERBUFFERUSAGE_UPLOAD, 1024), *down = transfer(SDL_GPU_TRANSFERBUFFERUSAGE_DOWNLOAD, 8192);
  Uint8 all[1024] = { 0 };
  SDL_memcpy(all, corners, sizeof corners); SDL_memcpy(all + 64, index, sizeof index); SDL_memcpy(all + 128, indirect, sizeof indirect);
  SDL_memcpy(all + 192, half, sizeof half); SDL_memcpy(all + 256, numbers, sizeof numbers); SDL_memcpy(all + 512, grid, sizeof grid); SDL_memcpy(all + 640, white, sizeof white);
  fill(up, all, sizeof all);
  SDL_GPUShader *vs = shader(quad_vert, sizeof quad_vert, SDL_GPU_SHADERSTAGE_VERTEX), *fs = shader(quad_frag, sizeof quad_frag, SDL_GPU_SHADERSTAGE_FRAGMENT);
  SDL_GPUVertexBufferDescription vbd = { .slot = 0, .pitch = 8 };
  SDL_GPUVertexAttribute va = { .location = 0, .format = SDL_GPU_VERTEXELEMENTFORMAT_FLOAT2 };
  SDL_GPUColorTargetDescription ctd = { .format = SDL_GPU_TEXTUREFORMAT_R8G8B8A8_UNORM };
  SDL_GPUGraphicsPipelineCreateInfo gp = { .vertex_shader = vs, .fragment_shader = fs,
    .vertex_input_state = { .vertex_buffer_descriptions = &vbd, .num_vertex_buffers = 1, .vertex_attributes = &va, .num_vertex_attributes = 1 },
    .primitive_type = SDL_GPU_PRIMITIVETYPE_TRIANGLELIST, .target_info = { .color_target_descriptions = &ctd, .num_color_targets = 1 } };
  SDL_GPUGraphicsPipeline *pipe = SDL_CreateGPUGraphicsPipeline(dev, &gp);
  OUT("pipeline", "%d %s", pipe != NULL, pipe ? "" : SDL_GetError());
  SDL_GPUComputePipelineCreateInfo cp = { .code = (const Uint8 *)sum_comp, .code_size = sizeof sum_comp, .entrypoint = "main", .format = SDL_GPU_SHADERFORMAT_SPIRV,
    .num_samplers = 1, .num_readonly_storage_textures = 1, .num_readonly_storage_buffers = 1, .num_readwrite_storage_textures = 1,
    .num_readwrite_storage_buffers = 1, .num_uniform_buffers = 1, .threadcount_x = 4, .threadcount_y = 1, .threadcount_z = 1 };
  SDL_GPUComputePipeline *comp = SDL_CreateGPUComputePipeline(dev, &cp);
  OUT("compute-pipeline", "%d %s", comp != NULL, comp ? "" : SDL_GetError());

  SDL_GPUCommandBuffer *cb = SDL_AcquireGPUCommandBuffer(dev);
  SDL_InsertGPUDebugLabel(cb, "start"); SDL_PushGPUDebugGroup(cb, "upload");
  SDL_GPUCopyPass *copy = SDL_BeginGPUCopyPass(cb);
  struct { SDL_GPUBuffer *to; Uint32 at, size; } bufs[] = { { vb, 0, sizeof corners }, { ib, 64, sizeof index }, { ind, 128, sizeof indirect }, { sb, 192, sizeof half }, { ro, 256, sizeof numbers } };
  for (int i = 0; i < 5; i++) { SDL_GPUTransferBufferLocation s = { up, bufs[i].at }; SDL_GPUBufferRegion d = { bufs[i].to, 0, bufs[i].size }; SDL_UploadToGPUBuffer(copy, &s, &d, false); }
  struct { SDL_GPUTexture *to; Uint32 at, w, h; } texs[] = { { plain, 640, 1, 1 }, { stored, 640, 1, 1 }, { a, 512, 4, 4 }, { mips, 512, 4, 4 } };
  for (int i = 0; i < 4; i++) { SDL_GPUTextureTransferInfo s = { up, texs[i].at }; SDL_GPUTextureRegion d = { .texture = texs[i].to, .w = texs[i].w, .h = texs[i].h, .d = 1 }; SDL_UploadToGPUTexture(copy, &s, &d, false); }
  SDL_GPUTextureLocation from = { .texture = a, .x = 1, .y = 1 }, to = { .texture = b };
  SDL_CopyGPUTextureToTexture(copy, &from, &to, 3, 3, 1, false);
  SDL_GPUBufferLocation bf = { ro, 8 }, bt = { copied, 4 }; SDL_CopyGPUBufferToBuffer(copy, &bf, &bt, 16, false);
  SDL_EndGPUCopyPass(copy); SDL_PopGPUDebugGroup(cb);
  SDL_GenerateMipmapsForGPUTexture(cb, mips);
  SDL_GPUBlitInfo blit = { .source = { .texture = a, .w = 4, .h = 4 }, .destination = { .texture = big, .w = 8, .h = 8 }, .load_op = SDL_GPU_LOADOP_DONT_CARE,
    .flip_mode = SDL_FLIP_HORIZONTAL, .filter = SDL_GPU_FILTER_NEAREST };
  SDL_BlitGPUTexture(cb, &blit);

  float shift[4] = { .25f, 0, 0, 0 }, tint[4] = { 1, .5f, 1, 1 };
  SDL_PushGPUVertexUniformData(cb, 0, shift, sizeof shift); SDL_PushGPUFragmentUniformData(cb, 0, tint, sizeof tint);
  SDL_GPUColorTargetInfo ct = { .texture = target, .clear_color = { 0, 0, 1, 1 }, .load_op = SDL_GPU_LOADOP_CLEAR, .store_op = SDL_GPU_STOREOP_STORE };
  SDL_GPURenderPass *rp = SDL_BeginGPURenderPass(cb, &ct, 1, NULL);
  SDL_BindGPUGraphicsPipeline(rp, pipe);
  SDL_GPUViewport view = { 0, 0, 16, 16, 0, 1 }; SDL_SetGPUViewport(rp, &view);
  SDL_Rect cut = { 0, 0, 16, 12 }; SDL_SetGPUScissor(rp, &cut);
  SDL_SetGPUBlendConstants(rp, (SDL_FColor){ 1, 1, 1, 1 }); SDL_SetGPUStencilReference(rp, 3);
  SDL_GPUBufferBinding bvb = { vb, 0 }, bib = { ib, 0 };
  SDL_BindGPUVertexBuffers(rp, 0, &bvb, 1); SDL_BindGPUIndexBuffer(rp, &bib, SDL_GPU_INDEXELEMENTSIZE_16BIT);
  SDL_GPUTextureSamplerBinding tsb = { plain, sampler };
  SDL_BindGPUVertexSamplers(rp, 0, &tsb, 1); SDL_BindGPUVertexStorageTextures(rp, 0, &stored, 1); SDL_BindGPUVertexStorageBuffers(rp, 0, &sb, 1);
  SDL_BindGPUFragmentSamplers(rp, 0, &tsb, 1); SDL_BindGPUFragmentStorageTextures(rp, 0, &stored, 1); SDL_BindGPUFragmentStorageBuffers(rp, 0, &sb, 1);
  SDL_DrawGPUIndexedPrimitives(rp, 6, 1, 0, 0, 0);
  SDL_EndGPURenderPass(rp);
  /* the two indirect draws over a second clear each, read back after each */
  SDL_GPUTexture *t2 = texture(SDL_GPU_TEXTUREUSAGE_COLOR_TARGET, 16, 16, 1), *t3 = texture(SDL_GPU_TEXTUREUSAGE_COLOR_TARGET, 16, 16, 1);
  for (int i = 0; i < 2; i++) {
    ct.texture = i ? t3 : t2; rp = SDL_BeginGPURenderPass(cb, &ct, 1, NULL);
    SDL_BindGPUGraphicsPipeline(rp, pipe); SDL_BindGPUVertexBuffers(rp, 0, &bvb, 1); SDL_BindGPUIndexBuffer(rp, &bib, SDL_GPU_INDEXELEMENTSIZE_16BIT);
    SDL_BindGPUVertexSamplers(rp, 0, &tsb, 1); SDL_BindGPUVertexStorageTextures(rp, 0, &stored, 1); SDL_BindGPUVertexStorageBuffers(rp, 0, &sb, 1);
    SDL_BindGPUFragmentSamplers(rp, 0, &tsb, 1); SDL_BindGPUFragmentStorageTextures(rp, 0, &stored, 1); SDL_BindGPUFragmentStorageBuffers(rp, 0, &sb, 1);
    if (i) SDL_DrawGPUPrimitivesIndirect(rp, ind, 20, 1); else SDL_DrawGPUIndexedPrimitivesIndirect(rp, ind, 0, 1);
    SDL_EndGPURenderPass(rp);
  }
  Uint32 add = 100; SDL_PushGPUComputeUniformData(cb, 0, &add, sizeof add);
  SDL_GPUStorageTextureReadWriteBinding wt = { .texture = made }; SDL_GPUStorageBufferReadWriteBinding wb = { .buffer = rw };
  SDL_GPUComputePass *pass = SDL_BeginGPUComputePass(cb, &wt, 1, &wb, 1);
  SDL_BindGPUComputePipeline(pass, comp);
  SDL_BindGPUComputeSamplers(pass, 0, &tsb, 1); SDL_BindGPUComputeStorageTextures(pass, 0, &stored, 1); SDL_BindGPUComputeStorageBuffers(pass, 0, &ro, 1);
  SDL_DispatchGPUCompute(pass, 2, 1, 1); SDL_EndGPUComputePass(pass);
  pass = SDL_BeginGPUComputePass(cb, &wt, 1, &wb, 1); SDL_BindGPUComputePipeline(pass, comp);
  SDL_BindGPUComputeSamplers(pass, 0, &tsb, 1); SDL_BindGPUComputeStorageTextures(pass, 0, &stored, 1); SDL_BindGPUComputeStorageBuffers(pass, 0, &ro, 1);
  SDL_DispatchGPUComputeIndirect(pass, ind, 36); SDL_EndGPUComputePass(pass);
  OUT("record", "%s", SDL_GetError()); SDL_ClearError();

  copy = SDL_BeginGPUCopyPass(cb);
  SDL_GPUTexture *reads[] = { target, t2, t3, b, big, made }; int side[] = { 16, 16, 16, 4, 8, 4 };
  for (int i = 0; i < 6; i++) { SDL_GPUTextureRegion s = { .texture = reads[i], .w = side[i], .h = side[i], .d = 1 }; SDL_GPUTextureTransferInfo d = { down, i * 1024 }; SDL_DownloadFromGPUTexture(copy, &s, &d); }
  { SDL_GPUTextureRegion s = { .texture = mips, .mip_level = 2, .w = 1, .h = 1, .d = 1 }; SDL_GPUTextureTransferInfo d = { down, 6144 }; SDL_DownloadFromGPUTexture(copy, &s, &d); }
  { SDL_GPUBufferRegion s = { rw, 0, sizeof numbers }; SDL_GPUTransferBufferLocation d = { down, 7168 }; SDL_DownloadFromGPUBuffer(copy, &s, &d); }
  { SDL_GPUBufferRegion s = { copied, 0, 24 }; SDL_GPUTransferBufferLocation d = { down, 7296 }; SDL_DownloadFromGPUBuffer(copy, &s, &d); }
  SDL_EndGPUCopyPass(copy);
  SDL_GPUFence *fence = SDL_SubmitGPUCommandBufferAndAcquireFence(cb);
  OUT("fence", "%d", fence != NULL);
  bool waited = SDL_WaitForGPUFences(dev, true, &fence, 1); OUT("wait-fence", "%d %d", waited, SDL_QueryGPUFence(dev, fence));
  SDL_ReleaseGPUFence(dev, fence);
  const Uint8 *got = SDL_MapGPUTransferBuffer(dev, down, false);
  const char *names[] = { "indexed", "indexed-indirect", "indirect", "copy-texture", "blit-flip", "compute-image" };
  static const int at[][2] = { { 2, 2 }, { 10, 8 }, { 8, 13 } };
  for (int i = 0; i < 6; i++) {
    const Uint8 *p = got + i * 1024; char line[128] = "";
    for (int k = 0; k < 3; k++) { int x = i < 3 ? at[k][0] : k, y = i < 3 ? at[k][1] : k / 2; const Uint8 *c = p + (y * side[i] + x) * 4; SDL_snprintf(line + SDL_strlen(line), 40, "%d,%d,%d ", c[0], c[1], c[2]); }
    OUT(names[i], "%s", line);
  }
  OUT("mipmap", "%d,%d,%d", got[6144], got[6145], got[6146]);
  const Uint32 *n = (const Uint32 *)(got + 7168); OUT("compute-buffer", "%u %u %u %u %u %u %u %u", n[0], n[1], n[3], n[4], n[7], n[8], n[11], n[15]);
  n = (const Uint32 *)(got + 7296); OUT("copy-buffer", "%u %u %u %u %u", n[1], n[2], n[3], n[4], n[5]);
  SDL_UnmapGPUTransferBuffer(dev, down);

  for (int i = 0; i < 3; i++) {
    cb = SDL_AcquireGPUCommandBuffer(dev); SDL_GPUTexture *sc = NULL; Uint32 w = 0, h = 0;
    bool ok = i == 1 ? SDL_AcquireGPUSwapchainTexture(cb, win, &sc, &w, &h) : SDL_WaitAndAcquireGPUSwapchainTexture(cb, win, &sc, &w, &h);
    if (i == 0) OUT("swapchain", "%d %d %ux%u", ok, sc != NULL, w, h); if (i == 1) OUT("swapchain-nowait", "%d", ok);
    if (sc) { SDL_GPUColorTargetInfo s = { .texture = sc, .clear_color = { 0, 1, 0, 1 }, .load_op = SDL_GPU_LOADOP_CLEAR, .store_op = SDL_GPU_STOREOP_STORE }; SDL_EndGPURenderPass(SDL_BeginGPURenderPass(cb, &s, 1, NULL)); SDL_SubmitGPUCommandBuffer(cb); }
    else SDL_CancelGPUCommandBuffer(cb);
    OUT("wait-swapchain", "%d", SDL_WaitForGPUSwapchain(dev, win));
  }
  cb = SDL_AcquireGPUCommandBuffer(dev); OUT("cancel", "%d", SDL_CancelGPUCommandBuffer(cb));
  OUT("idle", "%d", SDL_WaitForGPUIdle(dev));
  SDL_ReleaseGPUGraphicsPipeline(dev, pipe); SDL_ReleaseGPUComputePipeline(dev, comp); SDL_ReleaseGPUShader(dev, vs); SDL_ReleaseGPUShader(dev, fs);
  SDL_ReleaseGPUSampler(dev, sampler); SDL_ReleaseGPUTexture(dev, a); SDL_ReleaseGPUBuffer(dev, vb); SDL_ReleaseGPUTransferBuffer(dev, up);
  SDL_ReleaseWindowFromGPUDevice(dev, win); SDL_DestroyGPUDevice(dev); SDL_DestroyWindow(win);
  OUT("done", "%s", SDL_GetError()); SDL_Quit(); return 0;
}
