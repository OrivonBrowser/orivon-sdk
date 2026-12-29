/* Recording: what command.c, render.c, transfer.c and query.c share. */
#define CB VkCommandBuffer
static inline void ovk_cmd(CB c, uint16_t op, const uint32_t *w, uint32_t n) { ovk_put(&c->stream, op, w, n, 0, 0); }
static inline uint32_t ovk_bits(float f) { uint32_t u; memcpy(&u, &f, 4); return u; }
/* The buffer of a handle, with the bytes [start, end) of it noted as read or written. */
static inline struct ovk_buffer *ovk_uses(CB c, VkBuffer b, uint64_t start, uint64_t end, enum ovk_access_kind kind) {
  struct ovk_buffer *p = OVK_OBJECT(ovk_buffer, b);
  if (p) ovk_access(&c->accesses, p, start, end, kind);
  return p;
}
static inline struct ovk_buffer *ovk_reads(CB c, VkBuffer b, uint64_t start, uint64_t end) { return ovk_uses(c, b, start, end, OVK_READ); }
static inline struct ovk_buffer *ovk_writes(CB c, VkBuffer b, uint64_t start, uint64_t end) { return ovk_uses(c, b, start, end, OVK_WRITE); }
void ovk_record_viewport(CB c, const VkViewport *v);
void ovk_record_scissor(CB c, const VkRect2D *r);
void ovk_record_blend(CB c, const float k[4]);
void ovk_record_reference(CB c, uint32_t reference);
