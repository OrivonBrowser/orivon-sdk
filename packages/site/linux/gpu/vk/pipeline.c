/* Render passes, framebuffers and pipelines. A pipeline is made while the program waits, and the display
 * makes it with the card's async call. */
#include "ovk.h"
#include "pipeline.h"

#define NEW(type) struct type *self = calloc(1, sizeof *self); if (!self) return VK_ERROR_OUT_OF_HOST_MEMORY
#define WORDS 1024

struct words { uint32_t w[WORDS]; uint32_t n; };
static void word(struct words *o, uint32_t v) { if (o->n < WORDS) o->w[o->n++] = v; }
static void real(struct words *o, float f) { uint32_t u; memcpy(&u, &f, 4); word(o, u); }
static void name(struct words *o, const char *s) {
  uint32_t packed[8] = { 0 };
  strncpy((char *)packed, s, sizeof packed - 1);
  for (int i = 0; i < 8; i++) word(o, packed[i]);
}
/* Specialization constants of 4 bytes, which is bool, int, uint and float. */
static void spec(struct words *o, const VkSpecializationInfo *s) {
  uint32_t n = s ? s->mapEntryCount : 0;
  if (n > 64) n = 64;
  word(o, n);
  for (uint32_t i = 0; i < n; i++) {
    const VkSpecializationMapEntry *e = &s->pMapEntries[i];
    uint32_t v = 0;
    if (e->size == 4 && e->offset + 4 <= s->dataSize) memcpy(&v, (const char *)s->pData + e->offset, 4);
    else OVK_UNSUPPORTED("a specialization constant that is not 32 bits");
    word(o, e->constantID);
    word(o, v);
  }
}

/* ---- render passes ---- */
static VkResult new_pass(uint32_t nattach, uint32_t nsub, VkRenderPass *out, struct ovk_pass **made) {
  NEW(ovk_pass);
  self->nattach = nattach;
  self->nsub = nsub;
  self->attach = calloc(nattach + 1, sizeof *self->attach);
  self->subs = calloc(nsub + 1, sizeof *self->subs);
  if (!self->attach || !self->subs) return VK_ERROR_OUT_OF_HOST_MEMORY;
  *out = OVK_HANDLE(VkRenderPass, self);
  *made = self;
  return VK_SUCCESS;
}
OVK VkResult VKAPI_CALL vkCreateRenderPass(VkDevice d, const VkRenderPassCreateInfo *i, const VkAllocationCallbacks *a, VkRenderPass *out) {
  (void)d; (void)a;
  struct ovk_pass *p;
  VkResult r = new_pass(i->attachmentCount, i->subpassCount, out, &p);
  if (r) return r;
  memcpy(p->attach, i->pAttachments, i->attachmentCount * sizeof *p->attach);
  for (uint32_t s = 0; s < i->subpassCount; s++) {
    const VkSubpassDescription *from = &i->pSubpasses[s];
    struct ovk_pass_sub *to = &p->subs[s];
    to->ncolor = from->colorAttachmentCount > 8 ? 8 : from->colorAttachmentCount;
    for (uint32_t c = 0; c < to->ncolor; c++) {
      to->color[c] = from->pColorAttachments[c].attachment;
      to->resolve[c] = from->pResolveAttachments ? from->pResolveAttachments[c].attachment : VK_ATTACHMENT_UNUSED;
    }
    to->depth = from->pDepthStencilAttachment ? from->pDepthStencilAttachment->attachment : VK_ATTACHMENT_UNUSED;
    /* Each aspect has a layout of its own: the two mixed ones of 1.1 keep one of them writable. */
    VkImageLayout layout = from->pDepthStencilAttachment ? from->pDepthStencilAttachment->layout : VK_IMAGE_LAYOUT_UNDEFINED;
    to->depth_read_only = layout == VK_IMAGE_LAYOUT_DEPTH_STENCIL_READ_ONLY_OPTIMAL ? 3
      : layout == VK_IMAGE_LAYOUT_DEPTH_READ_ONLY_STENCIL_ATTACHMENT_OPTIMAL ? 1
      : layout == VK_IMAGE_LAYOUT_DEPTH_ATTACHMENT_STENCIL_READ_ONLY_OPTIMAL ? 2 : 0;
    to->ninput = from->inputAttachmentCount > 8 ? 8 : from->inputAttachmentCount;
    for (uint32_t c = 0; c < to->ninput; c++) to->input[c] = from->pInputAttachments[c].attachment;
  }
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroyRenderPass(VkDevice d, VkRenderPass pass, const VkAllocationCallbacks *a) {
  (void)d; (void)a;
  struct ovk_pass *p = OVK_OBJECT(ovk_pass, pass);
  if (p) { free(p->attach); free(p->subs); free(p); }
}
OVK void VKAPI_CALL vkGetRenderAreaGranularity(VkDevice d, VkRenderPass p, VkExtent2D *g) { (void)d; (void)p; *g = (VkExtent2D){ 1, 1 }; }
OVK VkResult VKAPI_CALL vkCreateFramebuffer(VkDevice d, const VkFramebufferCreateInfo *i, const VkAllocationCallbacks *a, VkFramebuffer *out) {
  (void)d; (void)a;
  NEW(ovk_framebuffer);
  self->n = i->attachmentCount;
  self->width = i->width;
  self->height = i->height;
  self->layers = i->layers;
  self->views = calloc(i->attachmentCount + 1, sizeof *self->views);
  if (!self->views) return VK_ERROR_OUT_OF_HOST_MEMORY;
  for (uint32_t k = 0; k < i->attachmentCount; k++) self->views[k] = OVK_OBJECT(ovk_view, i->pAttachments[k]);
  *out = OVK_HANDLE(VkFramebuffer, self);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroyFramebuffer(VkDevice d, VkFramebuffer fb, const VkAllocationCallbacks *a) {
  (void)d; (void)a;
  struct ovk_framebuffer *f = OVK_OBJECT(ovk_framebuffer, fb);
  if (f) { free(f->views); free(f); }
}

/* ---- graphics pipelines ---- */
static void attachment_formats(const VkGraphicsPipelineCreateInfo *i, uint32_t *color, uint32_t *ncolor, VkFormat *depth) {
  *ncolor = 0;
  *depth = VK_FORMAT_UNDEFINED;
  if (!i->renderPass) return;
  struct ovk_pass *p = OVK_OBJECT(ovk_pass, i->renderPass);
  const struct ovk_pass_sub *s = &p->subs[i->subpass];
  *ncolor = s->ncolor;
  for (uint32_t c = 0; c < s->ncolor; c++) color[c] = s->color[c] == VK_ATTACHMENT_UNUSED ? 0 : p->attach[s->color[c]].format;
  if (s->depth != VK_ATTACHMENT_UNUSED) *depth = p->attach[s->depth].format;
}
/* WebGPU has one stencil reference and one pair of masks for both faces, where Vulkan has them per face: each is taken
 * from the face that reads it and is drawn, so that faces which differ only in what they do not read draw right. */
static int reads_reference(const VkStencilOpState *s) {
  return (s->compareOp != VK_COMPARE_OP_NEVER && s->compareOp != VK_COMPARE_OP_ALWAYS) ||
         s->failOp == VK_STENCIL_OP_REPLACE || s->passOp == VK_STENCIL_OP_REPLACE || s->depthFailOp == VK_STENCIL_OP_REPLACE;
}
static int reads_compare(const VkStencilOpState *s) { return s->compareOp != VK_COMPARE_OP_NEVER && s->compareOp != VK_COMPARE_OP_ALWAYS; }
static int writes_stencil(const VkStencilOpState *s) { return s->failOp != VK_STENCIL_OP_KEEP || s->passOp != VK_STENCIL_OP_KEEP || s->depthFailOp != VK_STENCIL_OP_KEEP; }
static uint32_t shared_face(int front_reads, uint32_t front, int back_reads, uint32_t back, int said) {
  if (front_reads && back_reads && front != back && said) OVK_UNSUPPORTED("a stencil reference or mask that differs between front and back faces");
  return front_reads || !back_reads ? front : back;
}
/* The two faces with the values both are drawn with. */
static void one_stencil(const VkStencilOpState *front, const VkStencilOpState *back, VkCullModeFlags cull, uint32_t dynamic, VkStencilOpState out[2]) {
  int f = !(cull & VK_CULL_MODE_FRONT_BIT), b = !(cull & VK_CULL_MODE_BACK_BIT);
  uint32_t reference = shared_face(f && reads_reference(front), front->reference, b && reads_reference(back), back->reference, !(dynamic & 4));
  uint32_t compare = shared_face(f && reads_compare(front), front->compareMask, b && reads_compare(back), back->compareMask, !(dynamic & 1));
  uint32_t write = shared_face(f && writes_stencil(front), front->writeMask, b && writes_stencil(back), back->writeMask, !(dynamic & 2));
  out[0] = *front; out[1] = *back;
  for (int k = 0; k < 2; k++) { out[k].reference = reference; out[k].compareMask = compare; out[k].writeMask = write; }
}

static void stencil_face(struct words *o, const VkStencilOpState *s) {
  word(o, s->failOp); word(o, s->passOp); word(o, s->depthFailOp); word(o, s->compareOp);
  word(o, s->compareMask); word(o, s->writeMask);
}

/* Sends the pipeline to be made. The answer: whether it was, and the storage buffers its shaders write. */
static VkResult create(uint16_t op, struct words *o, struct ovk_pipeline *p) {
  uint32_t answer[2 + OVK_STORES] = { 1 };
  VkResult result = ovk_call(op, o->w, o->n, answer, sizeof answer);
  free(o);
  if (result == VK_SUCCESS && answer[0] == (uint32_t)VK_ERROR_OUT_OF_DEVICE_MEMORY) return VK_ERROR_OUT_OF_DEVICE_MEMORY;
  if (result != VK_SUCCESS || answer[0]) return VK_ERROR_INITIALIZATION_FAILED;
  p->stores_all = answer[1] > OVK_STORES;
  p->nstores = p->stores_all ? 0 : answer[1];
  memcpy(p->stores, answer + 2, p->nstores * 4);
  return VK_SUCCESS;
}

static VkResult graphics(const VkGraphicsPipelineCreateInfo *i, VkPipeline *out) {
  NEW(ovk_pipeline_state);
  self->base.id = ovk_new_id();
  self->base.point = VK_PIPELINE_BIND_POINT_GRAPHICS;
  struct words *o = calloc(1, sizeof *o);
  if (!o) return VK_ERROR_OUT_OF_HOST_MEMORY;
  word(o, self->base.id);
  word(o, OVK_OBJECT(ovk_pipeline_layout, i->layout)->id);
  const VkPipelineShaderStageCreateInfo *stage[2] = { 0, 0 };
  for (uint32_t k = 0; k < i->stageCount; k++) {
    if (i->pStages[k].stage == VK_SHADER_STAGE_VERTEX_BIT) stage[0] = &i->pStages[k];
    else if (i->pStages[k].stage == VK_SHADER_STAGE_FRAGMENT_BIT) stage[1] = &i->pStages[k];
    else OVK_UNSUPPORTED("geometry and tessellation shaders");
  }
  for (int k = 0; k < 2; k++) {
    word(o, stage[k] ? OVK_OBJECT(ovk_shader, stage[k]->module)->id : 0);
    name(o, stage[k] ? stage[k]->pName : "");
    spec(o, stage[k] ? stage[k]->pSpecializationInfo : 0);
  }
  const VkPipelineVertexInputStateCreateInfo *v = i->pVertexInputState;
  uint32_t nb = v ? v->vertexBindingDescriptionCount : 0, na = v ? v->vertexAttributeDescriptionCount : 0;
  if (nb > 16) nb = 16;
  if (na > 32) na = 32;
  word(o, nb);
  for (uint32_t k = 0; k < nb; k++) {
    word(o, v->pVertexBindingDescriptions[k].binding);
    word(o, v->pVertexBindingDescriptions[k].stride);
    word(o, v->pVertexBindingDescriptions[k].inputRate);
  }
  word(o, na);
  for (uint32_t k = 0; k < na; k++) {
    word(o, v->pVertexAttributeDescriptions[k].location);
    word(o, v->pVertexAttributeDescriptions[k].binding);
    word(o, v->pVertexAttributeDescriptions[k].format);
    word(o, v->pVertexAttributeDescriptions[k].offset);
  }
  for (uint32_t k = 0; k < nb; k++) {
    const VkVertexInputBindingDescription *d = &v->pVertexBindingDescriptions[k];
    if (d->binding >= OVK_MAX_BINDINGS) continue;
    self->base.stride[d->binding] = d->stride;
    self->base.instanced |= (uint32_t)(d->inputRate == VK_VERTEX_INPUT_RATE_INSTANCE) << d->binding;
    for (uint32_t j = 0; j < na; j++) {
      const VkVertexInputAttributeDescription *e = &v->pVertexAttributeDescriptions[j];
      uint32_t bytes = ovk_vertex_format_bytes(e->format), end = e->offset + (bytes ? bytes : 16);
      if (e->binding == d->binding && end > self->base.reach[d->binding]) self->base.reach[d->binding] = end;
    }
  }
  const VkPipelineRasterizationStateCreateInfo *r = i->pRasterizationState;
  self->base.strip = i->pInputAssemblyState->topology == VK_PRIMITIVE_TOPOLOGY_LINE_STRIP || i->pInputAssemblyState->topology == VK_PRIMITIVE_TOPOLOGY_TRIANGLE_STRIP;
  /* WebGPU restarts a strip at the largest index by itself; a fan is made into a list, which needs telling. */
  int fan_restart = i->pInputAssemblyState->primitiveRestartEnable && i->pInputAssemblyState->topology == VK_PRIMITIVE_TOPOLOGY_TRIANGLE_FAN;
  word(o, (uint32_t)i->pInputAssemblyState->topology | (fan_restart ? 0x100u : 0u));
  word(o, r->cullMode);
  word(o, r->frontFace);
  word(o, r->depthBiasEnable);
  real(o, r->depthBiasConstantFactor);
  real(o, r->depthBiasClamp);
  real(o, r->depthBiasSlopeFactor);
  word(o, r->depthClampEnable);
  word(o, r->rasterizerDiscardEnable);
  if (r->polygonMode != VK_POLYGON_MODE_FILL) OVK_UNSUPPORTED("line and point polygon modes");

  int discard = r->rasterizerDiscardEnable;
  const VkPipelineMultisampleStateCreateInfo *m = discard ? 0 : i->pMultisampleState;
  word(o, m ? m->rasterizationSamples : 1);
  word(o, m && m->pSampleMask ? m->pSampleMask[0] : 0xffffffffu);
  word(o, m ? m->alphaToCoverageEnable : 0);

  uint32_t color[8] = { 0 }, ncolor;
  VkFormat depth;
  attachment_formats(i, color, &ncolor, &depth);
  const VkPipelineDepthStencilStateCreateInfo *z = depth && !discard ? i->pDepthStencilState : 0;
  word(o, depth);
  word(o, z ? z->depthTestEnable : 0);
  word(o, z ? z->depthWriteEnable : 0);
  word(o, z ? z->depthCompareOp : VK_COMPARE_OP_ALWAYS);
  word(o, z ? z->stencilTestEnable : 0);
  const VkPipelineDynamicStateCreateInfo *dyn = i->pDynamicState;
  VkStencilOpState faces[2] = { 0 };
  if (z && z->stencilTestEnable) {
    uint32_t set = 0; /* 1 the compare mask, 2 the write mask, 4 the reference */
    for (uint32_t k = 0; dyn && k < dyn->dynamicStateCount; k++) {
      if (dyn->pDynamicStates[k] == VK_DYNAMIC_STATE_STENCIL_COMPARE_MASK) set |= 1;
      if (dyn->pDynamicStates[k] == VK_DYNAMIC_STATE_STENCIL_WRITE_MASK) set |= 2;
      if (dyn->pDynamicStates[k] == VK_DYNAMIC_STATE_STENCIL_REFERENCE) set |= 4;
    }
    one_stencil(&z->front, &z->back, r->cullMode, set, faces);
    stencil_face(o, &faces[0]); stencil_face(o, &faces[1]);
  }

  const VkPipelineColorBlendStateCreateInfo *b = ncolor && !discard ? i->pColorBlendState : 0;
  word(o, ncolor);
  for (uint32_t c = 0; c < ncolor; c++) {
    const VkPipelineColorBlendAttachmentState *s = b && c < b->attachmentCount ? &b->pAttachments[c] : 0;
    word(o, color[c]);
    word(o, s ? s->blendEnable : 0);
    word(o, s ? s->srcColorBlendFactor : 0);
    word(o, s ? s->dstColorBlendFactor : 0);
    word(o, s ? s->colorBlendOp : 0);
    word(o, s ? s->srcAlphaBlendFactor : 0);
    word(o, s ? s->dstAlphaBlendFactor : 0);
    word(o, s ? s->alphaBlendOp : 0);
    word(o, s ? s->colorWriteMask : 0);
  }
  if (b && b->logicOpEnable) OVK_UNSUPPORTED("logic operations");

  /* What the pipeline fixes and does not leave to the command buffer is recorded when it is bound. */
  int fixed_viewport = 1, fixed_scissor = 1, fixed_blend = 1, fixed_ref = 1, dynamic_bias = 0, dynamic_masks = 0; /* 1 the compare mask, 2 the write mask */
  for (uint32_t k = 0; dyn && k < dyn->dynamicStateCount; k++) {
    switch (dyn->pDynamicStates[k]) {
      case VK_DYNAMIC_STATE_VIEWPORT: fixed_viewport = 0; break;
      case VK_DYNAMIC_STATE_SCISSOR: fixed_scissor = 0; break;
      case VK_DYNAMIC_STATE_BLEND_CONSTANTS: fixed_blend = 0; break;
      case VK_DYNAMIC_STATE_STENCIL_REFERENCE: fixed_ref = 0; break;
      case VK_DYNAMIC_STATE_DEPTH_BIAS: dynamic_bias = 1; break;
      case VK_DYNAMIC_STATE_STENCIL_COMPARE_MASK: dynamic_masks |= 1; break;
      case VK_DYNAMIC_STATE_STENCIL_WRITE_MASK: dynamic_masks |= 2; break;
      case VK_DYNAMIC_STATE_LINE_WIDTH: break;
      default: OVK_UNSUPPORTED("a dynamic state besides viewport, scissor, blend constants, depth bias and the stencil's"); break;
    }
  }
  /* A pipeline that fixes what another left dynamic puts it back. */
  if (!dynamic_bias && r->depthBiasEnable) {
    self->has_bias = 1;
    self->bias[0] = r->depthBiasConstantFactor; self->bias[1] = r->depthBiasClamp; self->bias[2] = r->depthBiasSlopeFactor;
  }
  if (z && z->stencilTestEnable) {
    self->has_masks = 3 & ~dynamic_masks;
    self->masks[0] = faces[0].compareMask; self->masks[1] = faces[0].writeMask;
  }
  const VkPipelineViewportStateCreateInfo *vp = discard ? 0 : i->pViewportState;
  if (fixed_viewport && vp && vp->pViewports) { self->has_viewport = 1; self->viewport = vp->pViewports[0]; }
  if (fixed_scissor && vp && vp->pScissors) { self->has_scissor = 1; self->scissor = vp->pScissors[0]; }
  if (fixed_blend && b) { self->has_blend = 1; memcpy(self->blend, b->blendConstants, sizeof self->blend); }
  if (fixed_ref && z && z->stencilTestEnable) { self->has_reference = 1; self->reference = faces[0].reference; }

  VkResult result = create(OP_GRAPHICS_PIPELINE, o, &self->base);
  if (result != VK_SUCCESS) { free(self); return result; }
  *out = OVK_HANDLE(VkPipeline, self);
  return VK_SUCCESS;
}
OVK VkResult VKAPI_CALL vkCreateGraphicsPipelines(VkDevice d, VkPipelineCache cache, uint32_t n, const VkGraphicsPipelineCreateInfo *i, const VkAllocationCallbacks *a, VkPipeline *out) {
  (void)d; (void)cache; (void)a;
  VkResult result = VK_SUCCESS;
  for (uint32_t k = 0; k < n; k++) {
    out[k] = VK_NULL_HANDLE;
    VkResult r = graphics(&i[k], &out[k]);
    if (r) result = r;
  }
  return result;
}

static VkResult compute(const VkComputePipelineCreateInfo *i, VkPipeline *out) {
  NEW(ovk_pipeline_state);
  self->base.id = ovk_new_id();
  self->base.point = VK_PIPELINE_BIND_POINT_COMPUTE;
  struct words *o = calloc(1, sizeof *o);
  if (!o) return VK_ERROR_OUT_OF_HOST_MEMORY;
  word(o, self->base.id);
  word(o, OVK_OBJECT(ovk_pipeline_layout, i->layout)->id);
  word(o, OVK_OBJECT(ovk_shader, i->stage.module)->id);
  name(o, i->stage.pName);
  spec(o, i->stage.pSpecializationInfo);
  VkResult result = create(OP_COMPUTE_PIPELINE, o, &self->base);
  if (result != VK_SUCCESS) { free(self); return result; }
  *out = OVK_HANDLE(VkPipeline, self);
  return VK_SUCCESS;
}
OVK VkResult VKAPI_CALL vkCreateComputePipelines(VkDevice d, VkPipelineCache cache, uint32_t n, const VkComputePipelineCreateInfo *i, const VkAllocationCallbacks *a, VkPipeline *out) {
  (void)d; (void)cache; (void)a;
  VkResult result = VK_SUCCESS;
  for (uint32_t k = 0; k < n; k++) {
    out[k] = VK_NULL_HANDLE;
    VkResult r = compute(&i[k], &out[k]);
    if (r) result = r;
  }
  return result;
}
OVK void VKAPI_CALL vkDestroyPipeline(VkDevice d, VkPipeline pipeline, const VkAllocationCallbacks *a) {
  (void)d; (void)a;
  struct ovk_pipeline_state *p = OVK_OBJECT(ovk_pipeline_state, pipeline);
  if (p) { uint32_t w = p->base.id; ovk_send(OP_DESTROY, &w, 1); free(p); }
}

/* A cache has nothing to keep: the browser caches its own compiled shaders. */
struct ovk_cache { int unused; };
OVK VkResult VKAPI_CALL vkCreatePipelineCache(VkDevice d, const VkPipelineCacheCreateInfo *i, const VkAllocationCallbacks *a, VkPipelineCache *out) {
  (void)d; (void)i; (void)a;
  NEW(ovk_cache);
  *out = OVK_HANDLE(VkPipelineCache, self);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroyPipelineCache(VkDevice d, VkPipelineCache c, const VkAllocationCallbacks *a) { (void)d; (void)a; free(OVK_OBJECT(ovk_cache, c)); }
OVK VkResult VKAPI_CALL vkGetPipelineCacheData(VkDevice d, VkPipelineCache c, size_t *size, void *data) {
  (void)d; (void)c;
  const uint32_t header[8] = { 32, VK_PIPELINE_CACHE_HEADER_VERSION_ONE, VK_VENDOR_ID_MESA + 1, 0,
                               0x7669726f, 0x772d6e6f, 0x70676265, 0x31302d75 };
  if (!data) { *size = sizeof header; return VK_SUCCESS; }
  if (*size < sizeof header) { *size = 0; return VK_INCOMPLETE; }
  memcpy(data, header, sizeof header);
  *size = sizeof header;
  return VK_SUCCESS;
}
OVK VkResult VKAPI_CALL vkMergePipelineCaches(VkDevice d, VkPipelineCache to, uint32_t n, const VkPipelineCache *from) { (void)d; (void)to; (void)n; (void)from; return VK_SUCCESS; }
