/* Occlusion queries. A pool's results lie in the program's memory: a submit marks those its commands reset or
 * end as not there yet, and the display writes them with the submit's other answers. The card says whether
 * any sample passed, so a result is 0 or not 0 and the precise feature is not offered. */
#include "ovk.h"
#include "command.h"

#define MAX_QUERIES 4096

OVK VkResult VKAPI_CALL vkCreateQueryPool(VkDevice d, const VkQueryPoolCreateInfo *i, const VkAllocationCallbacks *a, VkQueryPool *out) {
  (void)d; (void)a;
  if (i->queryType != VK_QUERY_TYPE_OCCLUSION) {
    OVK_UNSUPPORTED("timestamp and pipeline statistics queries");
    return VK_ERROR_FEATURE_NOT_PRESENT;
  }
  if (i->queryCount > MAX_QUERIES) return VK_ERROR_OUT_OF_DEVICE_MEMORY;
  struct ovk_query_pool *p = calloc(1, sizeof *p);
  if (!p) return VK_ERROR_OUT_OF_HOST_MEMORY;
  p->id = ovk_new_id();
  p->n = i->queryCount;
  p->results = calloc(p->n + 1, sizeof *p->results);
  p->serial = calloc(p->n + 1, sizeof *p->serial);
  if (!p->results || !p->serial) { free(p->results); free(p->serial); free(p); return VK_ERROR_OUT_OF_HOST_MEMORY; }
  uint32_t w[3] = { p->id, p->n, ovk_addr(p->results) };
  ovk_send(OP_QUERY_POOL, w, 3);
  *out = OVK_HANDLE(VkQueryPool, p);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroyQueryPool(VkDevice d, VkQueryPool pool, const VkAllocationCallbacks *a) {
  (void)d; (void)a;
  struct ovk_query_pool *p = OVK_OBJECT(ovk_query_pool, pool);
  if (!p) return;
  ovk_send(OP_DESTROY, &p->id, 1);
  free(p->results);
  free(p->serial);
  free(p);
}

static void put(uint8_t *at, int wide, uint64_t value) {
  if (wide) memcpy(at, &value, 8);
  else { uint32_t v = (uint32_t)value; memcpy(at, &v, 4); }
}

OVK VkResult VKAPI_CALL vkGetQueryPoolResults(VkDevice d, VkQueryPool pool, uint32_t first, uint32_t n, size_t size, void *data,
    VkDeviceSize stride, VkQueryResultFlags flags) {
  (void)d;
  struct ovk_query_pool *p = OVK_OBJECT(ovk_query_pool, pool);
  int wide = flags & VK_QUERY_RESULT_64_BIT, with = flags & VK_QUERY_RESULT_WITH_AVAILABILITY_BIT;
  size_t word = wide ? 8 : 4;
  if (first > p->n || n > p->n - first || (n && (n - 1) * stride + word * (with ? 2 : 1) > size)) return VK_ERROR_DEVICE_LOST;
  VkResult result = VK_SUCCESS;
  for (uint32_t k = 0; k < n; k++) {
    uint32_t q = first + k;
    if ((flags & VK_QUERY_RESULT_WAIT_BIT) && p->serial[q] && ovk_wait(p->serial[q], UINT64_MAX)) return VK_ERROR_DEVICE_LOST;
    int there = p->serial[q] && ovk_completed(p->serial[q]) && p->results[q].available;
    uint8_t *at = (uint8_t *)data + k * stride;
    uint64_t value = (uint64_t)p->results[q].value[1] << 32 | p->results[q].value[0];
    if (there) put(at, wide, value);
    else if (flags & VK_QUERY_RESULT_PARTIAL_BIT) put(at, wide, 0);
    if (with) put(at + word, wide, there);
    if (!there) result = VK_NOT_READY;
  }
  return result;
}

static void note(VkCommandBuffer c, VkQueryPool pool, uint32_t first, uint32_t n, uint32_t ended) {
  struct ovk_query_pool *p = OVK_OBJECT(ovk_query_pool, pool);
  if (first > p->n || n > p->n - first) return;
  if (c->nqueries == c->query_room) {
    uint32_t more = c->query_room ? c->query_room * 2 : 16;
    struct ovk_query_op *items = more <= 1u << 16 ? realloc(c->queries, more * sizeof *items) : 0;
    if (!items) { c->stream.failed = 1; return; }
    c->queries = items;
    c->query_room = more;
  }
  c->queries[c->nqueries++] = (struct ovk_query_op){ p, first, n, ended };
}
OVK void VKAPI_CALL vkCmdResetQueryPool(VkCommandBuffer c, VkQueryPool pool, uint32_t first, uint32_t n) {
  uint32_t w[3] = { OVK_OBJECT(ovk_query_pool, pool)->id, first, n };
  ovk_cmd(c, CMD_RESET_QUERIES, w, 3);
  note(c, pool, first, n, 0);
}
OVK void VKAPI_CALL vkCmdBeginQuery(VkCommandBuffer c, VkQueryPool pool, uint32_t query, VkQueryControlFlags f) {
  (void)f;
  uint32_t w[2] = { OVK_OBJECT(ovk_query_pool, pool)->id, query };
  ovk_cmd(c, CMD_BEGIN_QUERY, w, 2);
}
OVK void VKAPI_CALL vkCmdEndQuery(VkCommandBuffer c, VkQueryPool pool, uint32_t query) {
  uint32_t w[2] = { OVK_OBJECT(ovk_query_pool, pool)->id, query };
  ovk_cmd(c, CMD_END_QUERY, w, 2);
  note(c, pool, query, 1, 1);
}
OVK void VKAPI_CALL vkCmdCopyQueryPoolResults(VkCommandBuffer c, VkQueryPool pool, uint32_t first, uint32_t n, VkBuffer buffer,
    VkDeviceSize offset, VkDeviceSize stride, VkQueryResultFlags flags) {
  /* Each result's own bytes. The card gets the program's first: a result that is not available, and what a stride
   * leaves between them, stays as it was. */
  uint64_t each = (flags & VK_QUERY_RESULT_64_BIT ? 8 : 4) * (flags & VK_QUERY_RESULT_WITH_AVAILABILITY_BIT ? 2 : 1);
  uint64_t end = n ? offset + (n - 1) * stride + each : offset;
  if (n) ovk_reads(c, buffer, offset, end);
  struct ovk_buffer *b = ovk_writes(c, buffer, offset, end);
  if (!b) return;
  uint32_t w[9] = { OVK_OBJECT(ovk_query_pool, pool)->id, first, n, b->id, 0, 0, 0, 0, flags };
  ovk_u64(w + 4, offset);
  ovk_u64(w + 6, stride);
  ovk_cmd(c, CMD_COPY_QUERIES, w, 9);
}
OVK void VKAPI_CALL vkCmdWriteTimestamp(VkCommandBuffer c, VkPipelineStageFlagBits s, VkQueryPool p, uint32_t q) { (void)c; (void)s; (void)p; (void)q; }
