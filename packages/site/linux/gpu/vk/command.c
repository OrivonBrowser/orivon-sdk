/* Command pools and buffers. A buffer is a stream of records in the program's memory, read by the display
 * at vkQueueSubmit. Barriers say nothing here: WebGPU orders the work itself. */
#include "ovk.h"
#include "command.h"
#include "pipeline.h"

OVK VkResult VKAPI_CALL vkCreateCommandPool(VkDevice d, const VkCommandPoolCreateInfo *i, const VkAllocationCallbacks *a, VkCommandPool *out) {
  (void)d; (void)i; (void)a;
  struct ovk_pool_cmd *p = calloc(1, sizeof *p);
  if (!p) return VK_ERROR_OUT_OF_HOST_MEMORY;
  *out = OVK_HANDLE(VkCommandPool, p);
  return VK_SUCCESS;
}
static void reset(CB c) {
  c->stream.bytes = 0;
  c->stream.failed = 0;
  c->accesses.n = 0;
  c->accesses.failed = 0;
  c->nqueries = 0;
  c->nevents = 0;
  c->graphics = c->compute = 0;
  c->nstored[0] = c->nstored[1] = 0;
  memset(c->vertex, 0, sizeof c->vertex);
  memset(&c->index, 0, sizeof c->index);
  c->pass = 0;
  c->linear.n = c->linear_written.n = 0;
}
static void release(CB c) {
  ovk_clear(&c->linear);
  ovk_clear(&c->linear_written);
  free(c->stream.data);
  free(c->accesses.items);
  free(c->queries);
  free(c->events);
  free(c->clears);
  free(c);
}
OVK void VKAPI_CALL vkDestroyCommandPool(VkDevice d, VkCommandPool pool, const VkAllocationCallbacks *a) {
  (void)d; (void)a;
  struct ovk_pool_cmd *p = OVK_OBJECT(ovk_pool_cmd, pool);
  if (!p) return;
  for (uint32_t i = 0; i < p->buffers.n; i++) release(p->buffers.items[i]);
  ovk_clear(&p->buffers);
  free(p);
}
OVK VkResult VKAPI_CALL vkResetCommandPool(VkDevice d, VkCommandPool pool, VkCommandPoolResetFlags f) {
  (void)d; (void)f;
  struct ovk_pool_cmd *p = OVK_OBJECT(ovk_pool_cmd, pool);
  for (uint32_t i = 0; i < p->buffers.n; i++) reset(p->buffers.items[i]);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkTrimCommandPool(VkDevice d, VkCommandPool p, VkCommandPoolTrimFlags f) { (void)d; (void)p; (void)f; }
OVK VkResult VKAPI_CALL vkAllocateCommandBuffers(VkDevice d, const VkCommandBufferAllocateInfo *i, CB *out) {
  struct ovk_pool_cmd *p = OVK_OBJECT(ovk_pool_cmd, i->commandPool);
  for (uint32_t k = 0; k < i->commandBufferCount; k++) {
    CB c = calloc(1, sizeof *c);
    if (!c || ovk_add(&p->buffers, c)) return VK_ERROR_OUT_OF_HOST_MEMORY;
    c->magic = OVK_MAGIC;
    c->device = d;
    c->pool = p;
    out[k] = c;
  }
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkFreeCommandBuffers(VkDevice d, VkCommandPool pool, uint32_t n, const CB *buffers) {
  (void)d;
  struct ovk_pool_cmd *p = OVK_OBJECT(ovk_pool_cmd, pool);
  for (uint32_t k = 0; k < n; k++)
    if (buffers[k]) { ovk_remove(&p->buffers, buffers[k]); release(buffers[k]); }
}
OVK VkResult VKAPI_CALL vkBeginCommandBuffer(CB c, const VkCommandBufferBeginInfo *i) {
  reset(c);
  (void)i;
  return VK_SUCCESS;
}
OVK VkResult VKAPI_CALL vkEndCommandBuffer(CB c) { return c->stream.failed || c->accesses.failed ? VK_ERROR_OUT_OF_HOST_MEMORY : VK_SUCCESS; }
OVK VkResult VKAPI_CALL vkResetCommandBuffer(CB c, VkCommandBufferResetFlags f) { (void)f; reset(c); return VK_SUCCESS; }

OVK void VKAPI_CALL vkCmdExecuteCommands(CB c, uint32_t n, const CB *others) {
  for (uint32_t k = 0; k < n; k++) {
    const struct VkCommandBuffer_T *o = others[k];
    size_t need = c->stream.bytes + o->stream.bytes;
    if (need > c->stream.room) {
      uint8_t *data = realloc(c->stream.data, need);
      if (!data) { c->stream.failed = 1; return; }
      c->stream.data = data;
      c->stream.room = need;
    }
    if (o->stream.bytes) memcpy(c->stream.data + c->stream.bytes, o->stream.data, o->stream.bytes);
    c->stream.bytes = need;
    for (uint32_t j = 0; j < o->linear.n; j++) ovk_linear_touch(c, o->linear.items[j], 0);
    for (uint32_t j = 0; j < o->linear_written.n; j++) ovk_linear_touch(c, o->linear_written.items[j], 1);
    for (size_t j = 0; j < o->accesses.n; j++) {
      const struct ovk_access *a = &o->accesses.items[j];
      if (a->kind == OVK_INDEXED) ovk_access_indexed(&c->accesses, a);
      else ovk_access(&c->accesses, a->buffer, a->start, a->end, (enum ovk_access_kind)a->kind);
    }
    for (uint32_t j = 0; j < o->nqueries && c->nqueries < 1u << 16; j++) {
      if (c->nqueries == c->query_room) {
        struct ovk_query_op *items = realloc(c->queries, (c->query_room * 2 + 16) * sizeof *items);
        if (!items) { c->stream.failed = 1; return; }
        c->queries = items;
        c->query_room = c->query_room * 2 + 16;
      }
      c->queries[c->nqueries++] = o->queries[j];
    }
    for (uint32_t j = 0; j < o->nevents; j++) ovk_event_note(c, o->events[j].event, o->events[j].set);
  }
}

/* ---- state and draws ---- */
void ovk_record_viewport(CB c, const VkViewport *v) {
  uint32_t w[6] = { ovk_bits(v->x), ovk_bits(v->y), ovk_bits(v->width), ovk_bits(v->height), ovk_bits(v->minDepth), ovk_bits(v->maxDepth) };
  ovk_cmd(c, CMD_VIEWPORT, w, 6);
}
void ovk_record_scissor(CB c, const VkRect2D *r) {
  uint32_t w[4] = { r->offset.x, r->offset.y, r->extent.width, r->extent.height };
  ovk_cmd(c, CMD_SCISSOR, w, 4);
}
void ovk_record_blend(CB c, const float k[4]) {
  uint32_t w[4] = { ovk_bits(k[0]), ovk_bits(k[1]), ovk_bits(k[2]), ovk_bits(k[3]) };
  ovk_cmd(c, CMD_BLEND_CONSTANT, w, 4);
}
void ovk_record_reference(CB c, uint32_t reference) { ovk_cmd(c, CMD_STENCIL_REF, &reference, 1); }

OVK void VKAPI_CALL vkCmdBindPipeline(CB c, VkPipelineBindPoint point, VkPipeline pipeline) {
  struct ovk_pipeline_state *p = OVK_OBJECT(ovk_pipeline_state, pipeline);
  uint32_t w[2] = { point, p->base.id };
  ovk_cmd(c, CMD_BIND_PIPELINE, w, 2);
  if (p->has_viewport) ovk_record_viewport(c, &p->viewport);
  if (p->has_scissor) ovk_record_scissor(c, &p->scissor);
  if (p->has_blend) ovk_record_blend(c, p->blend);
  if (p->has_reference) ovk_record_reference(c, p->reference);
  if (p->has_bias) { uint32_t b[3] = { ovk_bits(p->bias[0]), ovk_bits(p->bias[1]), ovk_bits(p->bias[2]) }; ovk_cmd(c, CMD_DEPTH_BIAS, b, 3); }
  for (uint32_t k = 0; k < 2; k++)
    if (p->has_masks >> k & 1) { uint32_t m[2] = { k, p->masks[k] }; ovk_cmd(c, CMD_STENCIL_MASK, m, 2); }
  if (point == VK_PIPELINE_BIND_POINT_GRAPHICS) c->graphics = &p->base;
  else c->compute = &p->base;
}
OVK void VKAPI_CALL vkCmdSetViewport(CB c, uint32_t first, uint32_t n, const VkViewport *v) { if (!first && n) ovk_record_viewport(c, v); }
OVK void VKAPI_CALL vkCmdSetScissor(CB c, uint32_t first, uint32_t n, const VkRect2D *r) { if (!first && n) ovk_record_scissor(c, r); }
OVK void VKAPI_CALL vkCmdSetBlendConstants(CB c, const float k[4]) { ovk_record_blend(c, k); }
OVK void VKAPI_CALL vkCmdSetStencilReference(CB c, VkStencilFaceFlags faces, uint32_t r) { (void)faces; ovk_record_reference(c, r); }
OVK void VKAPI_CALL vkCmdSetLineWidth(CB c, float w) { (void)c; if (w != 1) OVK_UNSUPPORTED("lines wider than one"); }
OVK void VKAPI_CALL vkCmdSetDepthBias(CB c, float constant, float clamp, float slope) {
  uint32_t w[3] = { ovk_bits(constant), ovk_bits(clamp), ovk_bits(slope) };
  ovk_cmd(c, CMD_DEPTH_BIAS, w, 3);
}
OVK void VKAPI_CALL vkCmdSetDepthBounds(CB c, float a, float b) { (void)c; (void)a; (void)b; OVK_UNSUPPORTED("depth bounds"); }
/* WebGPU has one mask for both faces. */
static void mask(CB c, uint32_t which, VkStencilFaceFlags faces, uint32_t m) {
  if (faces != VK_STENCIL_FACE_FRONT_AND_BACK) OVK_UNSUPPORTED("a stencil mask of one face");
  uint32_t w[2] = { which, m };
  ovk_cmd(c, CMD_STENCIL_MASK, w, 2);
}
OVK void VKAPI_CALL vkCmdSetStencilCompareMask(CB c, VkStencilFaceFlags f, uint32_t m) { mask(c, 0, f, m); }
OVK void VKAPI_CALL vkCmdSetStencilWriteMask(CB c, VkStencilFaceFlags f, uint32_t m) { mask(c, 1, f, m); }
OVK void VKAPI_CALL vkCmdSetDeviceMask(CB c, uint32_t m) { (void)c; (void)m; }

static int is_dynamic(VkDescriptorType t) {
  return t == VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER_DYNAMIC || t == VK_DESCRIPTOR_TYPE_STORAGE_BUFFER_DYNAMIC;
}
static void bound_store(CB c, uint32_t point, uint32_t place, struct ovk_buffer *b, uint64_t start, uint64_t end) {
  if (c->nstored[point] == OVK_BOUND_STORES) ovk_access(&c->accesses, b, start, end, OVK_STORE);
  else c->stored[point][c->nstored[point]++] = (struct ovk_bound_store){ place, 0, b, start, end };
}
/* At a draw or dispatch: what the bound pipeline writes of what is bound, once each. */
static void stores(CB c, uint32_t point) {
  const struct ovk_pipeline *p = point ? c->compute : c->graphics;
  if (!p || (!p->nstores && !p->stores_all)) return;
  for (uint32_t i = 0; i < c->nstored[point]; i++) {
    struct ovk_bound_store *s = &c->stored[point][i];
    int written = p->stores_all;
    for (uint32_t k = 0; k < p->nstores && !written; k++) written = p->stores[k] == s->place;
    if (written && !s->noted) s->noted = 1, ovk_access(&c->accesses, s->buffer, s->start, s->end, OVK_STORE);
  }
}
/* What a bound set lets the shaders reach, with the dynamic offsets taken in the order of bindings. */
static uint32_t reach(CB c, uint32_t point, uint32_t set, const struct ovk_set *s, const uint32_t *dynamic, uint32_t left) {
  const struct ovk_set_layout *l = s->layout;
  uint32_t taken = 0, e = 0;
  for (uint32_t k = 0; k < l->n; k++) {
    VkDescriptorType t = l->bindings[k].descriptorType;
    int writes = t == VK_DESCRIPTOR_TYPE_STORAGE_BUFFER || t == VK_DESCRIPTOR_TYPE_STORAGE_BUFFER_DYNAMIC;
    for (uint32_t j = 0; j < l->bindings[k].descriptorCount; j++, e++) {
      uint64_t add = is_dynamic(t) && taken < left ? dynamic[taken] : 0;
      taken += is_dynamic(t);
      const struct ovk_set_entry *entry = &s->entries[e];
      ovk_linear_touch(c, entry->image, 0);
      if (!entry->buffer) continue;
      uint64_t start = entry->offset + add;
      ovk_access(&c->accesses, entry->buffer, start, start + entry->range, OVK_READ);
      if (writes) bound_store(c, point, set << 16 | l->bindings[k].binding, entry->buffer, start, start + entry->range);
    }
  }
  return taken < left ? taken : left;
}
OVK void VKAPI_CALL vkCmdBindDescriptorSets(CB c, VkPipelineBindPoint point, VkPipelineLayout layout, uint32_t first, uint32_t n,
    const VkDescriptorSet *sets, uint32_t ndyn, const uint32_t *dyn) {
  uint32_t w[5 + OVK_MAX_SETS + 32] = { point, OVK_OBJECT(ovk_pipeline_layout, layout)->id, first, n, ndyn };
  if (n > OVK_MAX_SETS || first > OVK_MAX_SETS - n || ndyn > 32) return;
  uint32_t taken = 0;
  for (uint32_t k = 0; k < n; k++) {
    struct ovk_set *s = OVK_OBJECT(ovk_set, sets[k]);
    w[5 + k] = s ? s->id : 0;
    /* What this place held before is no longer bound. */
    uint32_t bp = point == VK_PIPELINE_BIND_POINT_COMPUTE, kept = 0;
    for (uint32_t i = 0; i < c->nstored[bp]; i++)
      if (c->stored[bp][i].place >> 16 != first + k) c->stored[bp][kept++] = c->stored[bp][i];
    c->nstored[bp] = kept;
    if (s) taken += reach(c, bp, first + k, s, dyn + taken, ndyn - taken);
  }
  if (ndyn) memcpy(w + 5 + n, dyn, ndyn * 4);
  ovk_cmd(c, CMD_BIND_SETS, w, 5 + n + ndyn);
}
OVK void VKAPI_CALL vkCmdBindVertexBuffers(CB c, uint32_t first, uint32_t n, const VkBuffer *buffers, const VkDeviceSize *offsets) {
  uint32_t w[2 + 16 * 3] = { first, n };
  if (n > 16 || first > OVK_MAX_BINDINGS - n) return;
  for (uint32_t k = 0; k < n; k++) {
    struct ovk_buffer *b = OVK_OBJECT(ovk_buffer, buffers[k]);
    c->vertex[first + k].buffer = b;
    c->vertex[first + k].offset = offsets[k];
    w[2 + k * 3] = b ? b->id : 0;
    ovk_u64(w + 3 + k * 3, offsets[k]);
  }
  ovk_cmd(c, CMD_BIND_VERTEX, w, 2 + n * 3);
}
OVK void VKAPI_CALL vkCmdBindIndexBuffer(CB c, VkBuffer buffer, VkDeviceSize offset, VkIndexType type) {
  struct ovk_buffer *b = OVK_OBJECT(ovk_buffer, buffer);
  c->index.buffer = b;
  c->index.offset = offset;
  c->index_bytes = type == VK_INDEX_TYPE_UINT32 ? 4 : 2;
  uint32_t w[4] = { b->id, 0, 0, type };
  ovk_u64(w + 1, offset);
  ovk_cmd(c, CMD_BIND_INDEX, w, 4);
}

/* The bytes of the vertex buffers a draw reads. `vertices` is 0 where an index or the card says which. */
static void reads_vertices(CB c, uint64_t vertices, uint64_t instances, const struct ovk_access *indexed) {
  const struct ovk_pipeline *p = c->graphics;
  if (!p) return;
  for (uint32_t k = 0; k < OVK_MAX_BINDINGS; k++) {
    struct ovk_buffer *b = c->vertex[k].buffer;
    if (!b || !p->reach[k]) continue;
    uint64_t steps = p->instanced >> k & 1 ? instances : vertices;
    if (indexed && !(p->instanced >> k & 1) && p->stride[k]) {
      struct ovk_access draw = *indexed;
      draw.buffer = b;
      draw.start = c->vertex[k].offset;
      draw.end = b->size;
      draw.stride = p->stride[k];
      draw.reach = p->reach[k];
      ovk_access_indexed(&c->accesses, &draw);
      continue;
    }
    uint64_t end = steps && p->stride[k] ? c->vertex[k].offset + (steps - 1) * p->stride[k] + p->reach[k] : b->size;
    ovk_access(&c->accesses, b, c->vertex[k].offset, end, OVK_READ);
  }
}
static void reads_indices(CB c, uint64_t end) {
  if (c->index.buffer) ovk_access(&c->accesses, c->index.buffer, c->index.offset, end ? c->index.offset + end : c->index.buffer->size, OVK_READ);
}
OVK void VKAPI_CALL vkCmdPushConstants(CB c, VkPipelineLayout layout, VkShaderStageFlags stages, uint32_t offset, uint32_t size, const void *values) {
  (void)layout; (void)stages;
  if (offset > OVK_PUSH_BYTES || size > OVK_PUSH_BYTES - offset) return;
  uint32_t w[2] = { offset, size };
  ovk_put(&c->stream, CMD_PUSH, w, 2, values, size);
}
OVK void VKAPI_CALL vkCmdDraw(CB c, uint32_t n, uint32_t instances, uint32_t first, uint32_t firstInstance) {
  if (n && instances) reads_vertices(c, (uint64_t)first + n, (uint64_t)firstInstance + instances, 0), stores(c, 0);
  uint32_t w[4] = { n, instances, first, firstInstance };
  ovk_cmd(c, CMD_DRAW, w, 4);
}
OVK void VKAPI_CALL vkCmdDrawIndexed(CB c, uint32_t n, uint32_t instances, uint32_t first, int32_t vertexOffset, uint32_t firstInstance) {
  if (n && instances) {
    struct ovk_access draw = { .index = c->index.buffer, .base = vertexOffset, .size = c->index_bytes,
      .istart = c->index.offset + (uint64_t)first * c->index_bytes, .iend = c->index.offset + ((uint64_t)first + n) * c->index_bytes,
      .restart = c->graphics && c->graphics->strip };
    reads_vertices(c, 0, (uint64_t)firstInstance + instances, draw.index ? &draw : 0);
    reads_indices(c, ((uint64_t)first + n) * c->index_bytes);
    stores(c, 0);
  }
  uint32_t w[5] = { n, instances, first, (uint32_t)vertexOffset, firstInstance };
  ovk_cmd(c, CMD_DRAW_INDEXED, w, 5);
}
static void indirect(CB c, VkBuffer buffer, VkDeviceSize offset, uint32_t count, uint32_t stride, uint32_t indexed) {
  struct ovk_buffer *b = ovk_reads(c, buffer, offset, count ? offset + (uint64_t)(count - 1) * stride + (indexed ? 20 : 16) : offset);
  reads_vertices(c, 0, 0, 0);
  if (indexed) reads_indices(c, 0);
  stores(c, 0);
  uint32_t w[6] = { b->id, 0, 0, count, stride, indexed };
  ovk_u64(w + 1, offset);
  ovk_cmd(c, CMD_DRAW_INDIRECT, w, 6);
}
OVK void VKAPI_CALL vkCmdDrawIndirect(CB c, VkBuffer b, VkDeviceSize o, uint32_t n, uint32_t stride) { indirect(c, b, o, n, stride, 0); }
OVK void VKAPI_CALL vkCmdDrawIndexedIndirect(CB c, VkBuffer b, VkDeviceSize o, uint32_t n, uint32_t stride) { indirect(c, b, o, n, stride, 1); }
OVK void VKAPI_CALL vkCmdDispatch(CB c, uint32_t x, uint32_t y, uint32_t z) {
  uint32_t w[3] = { x, y, z };
  if (x && y && z) stores(c, 1);
  ovk_cmd(c, CMD_DISPATCH, w, 3);
}
OVK void VKAPI_CALL vkCmdDispatchBase(CB c, uint32_t bx, uint32_t by, uint32_t bz, uint32_t x, uint32_t y, uint32_t z) {
  if (bx || by || bz) OVK_UNSUPPORTED("a dispatch base");
  vkCmdDispatch(c, x, y, z);
}
OVK void VKAPI_CALL vkCmdDispatchIndirect(CB c, VkBuffer buffer, VkDeviceSize offset) {
  struct ovk_buffer *b = ovk_reads(c, buffer, offset, offset + 12);
  uint32_t w[3] = { b->id };
  ovk_u64(w + 1, offset);
  stores(c, 1);
  ovk_cmd(c, CMD_DISPATCH_INDIRECT, w, 3);
}

OVK void VKAPI_CALL vkCmdPipelineBarrier(CB c, VkPipelineStageFlags a, VkPipelineStageFlags b, VkDependencyFlags f, uint32_t m,
    const VkMemoryBarrier *mb, uint32_t n, const VkBufferMemoryBarrier *bb, uint32_t i, const VkImageMemoryBarrier *ib) {
  (void)c; (void)a; (void)b; (void)f; (void)m; (void)mb; (void)n; (void)bb; (void)i; (void)ib;
}
