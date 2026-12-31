/* What a submit sends. A command buffer notes the bytes of each buffer its commands read and write; at
 * vkQueueSubmit the reads of host memory are compared, unit by unit, with what was sent last, and what
 * differs is named to the display, which reads it from the program's memory. */
#include <wasm_simd128.h>
#include "ovk.h"
#include "access.h"

#define UNIT 256u
#define SMALL 1024u  /* not worth comparing */
#define JOIN 4096u   /* one write carries a gap this long */
#define MAX_RUNS 64  /* of one buffer in one submit, before they are sent as one */

/* The last note of this buffer among the few before: a draw notes several buffers, and the next draw the same
 * ones again. Only the last of one buffer may take a new range, so that its notes stay in their order. */
static struct ovk_access *latest(struct ovk_accesses *a, const struct ovk_buffer *b) {
  for (size_t i = a->n; i > 0 && i + 8 > a->n; i--)
    if (a->items[i - 1].buffer == b) return &a->items[i - 1];
  return 0;
}

void ovk_access(struct ovk_accesses *a, struct ovk_buffer *b, uint64_t start, uint64_t end, enum ovk_access_kind kind) {
  if (!b || start >= b->size) return;
  if (end > b->size) end = b->size;
  struct ovk_access *last = latest(a, b);
  if (last && kind != OVK_INDEXED && last->kind == (uint32_t)kind && start <= last->end && end >= last->start) {
    if (start < last->start) last->start = start;
    if (end > last->end) last->end = end;
    return;
  }
  if (a->n == a->room) {
    size_t more = a->room ? a->room * 2 : 16;
    struct ovk_access *items = more <= 1u << 20 ? realloc(a->items, more * sizeof *items) : 0;
    if (!items) { a->failed = 1; return; }
    a->items = items;
    a->room = more;
  }
  a->items[a->n++] = (struct ovk_access){ b, start, end, kind };
}

/* A draw, not joined with others: its range is known only when its indices are. */
void ovk_access_indexed(struct ovk_accesses *a, const struct ovk_access *draw) {
  const struct ovk_access *last = latest(a, draw->buffer);
  if (last && last->kind == OVK_INDEXED && last->index == draw->index && last->start == draw->start &&
      last->istart == draw->istart && last->iend == draw->iend && last->base == draw->base && last->stride == draw->stride &&
      last->reach == draw->reach && last->size == draw->size && last->restart == draw->restart) return;
  size_t before = a->n;
  ovk_access(a, draw->buffer, draw->start, draw->end, OVK_INDEXED);
  if (a->n > before) a->items[a->n - 1] = *draw, a->items[a->n - 1].kind = OVK_INDEXED;
}

void ovk_buffer_free(struct ovk_buffer *b) {
  free(b->shadow);
  free(b->valid);
  free(b);
}

#define CHUNK 4096u

/* 0 when the `n` bytes at `a` and `b` are the same. */
static int differs(const uint8_t *a, const uint8_t *b, size_t n) {
  for (; n >= 128; n -= 128, a += 128, b += 128) {
    v128_t d = wasm_v128_xor(wasm_v128_load(a), wasm_v128_load(b));
#define ALSO(i) d = wasm_v128_or(d, wasm_v128_xor(wasm_v128_load(a + 16 * i), wasm_v128_load(b + 16 * i)))
    ALSO(1); ALSO(2); ALSO(3); ALSO(4); ALSO(5); ALSO(6); ALSO(7);
#undef ALSO
    if (wasm_v128_any_true(d)) return 1;
  }
  return n ? memcmp(a, b, n) != 0 : 0;
}

/* Whether a submit that is not done writes in [start, end): the program's bytes there are stale. */
static int pending(const struct ovk_buffer *b, uint64_t start, uint64_t end) {
  for (uint32_t i = 0; i < b->nwritten; i++)
    if (b->written[i].start < end && b->written[i].end > start) return 1;
  return 0;
}

struct runs { struct ovk_upload *items; size_t n, room; int failed; };
static void run(struct runs *r, struct ovk_buffer *b, uint64_t start, uint64_t end) {
  b->version++;
  if (r->n) {
    struct ovk_upload *last = &r->items[r->n - 1];
    if (last->buffer == b && start >= last->start && start <= last->end + JOIN && !pending(b, last->end, start)) { if (end > last->end) last->end = end; return; }
  }
  if (r->n == r->room) {
    size_t more = r->room ? r->room * 2 : 64;
    struct ovk_upload *items = realloc(r->items, more * sizeof *items);
    if (!items) { r->failed = 1; return; }
    r->items = items;
    r->room = more;
  }
  r->items[r->n++] = (struct ovk_upload){ b, start, end };
}

static int valid(const struct ovk_buffer *b, uint64_t unit) { return b->valid[unit / 32] >> (unit % 32) & 1; }
static void mark(struct ovk_buffer *b, uint64_t unit, int on) {
  if (on) b->valid[unit / 32] |= 1u << (unit % 32);
  else b->valid[unit / 32] &= ~(1u << (unit % 32));
}
/* Whether every unit of the chunk that starts at `unit` is held. */
static int held_chunk(const struct ovk_buffer *b, uint64_t unit) {
  uint32_t bits = b->valid[unit / 32] >> (unit % 32);
  return (bits & 0xffff) == 0xffff;
}
static void forget(struct ovk_buffer *b, uint64_t start, uint64_t end) {
  if (b->valid) for (uint64_t u = start / UNIT; u * UNIT < end; u++) mark(b, u, 0);
}

/* The runs of [start, end) that the display does not hold. */
static void changed(struct runs *r, struct ovk_buffer *b, uint64_t start, uint64_t end) {
  const uint8_t *map = b->memory->map + b->offset;
  if (end - start <= SMALL || b->skip) {
    forget(b, start, end);
    if (b->skip && end - start > SMALL) b->skip--;
    run(r, b, start, end);
    return;
  }
  if (!b->shadow) {
    uint64_t units = (b->size + UNIT - 1) / UNIT;
    b->shadow = malloc((size_t)b->size);
    b->valid = calloc((size_t)(units / 32 + 1), 4);
    if (!b->shadow || !b->valid) {
      free(b->shadow);
      free(b->valid);
      b->shadow = 0;
      b->valid = 0;
      run(r, b, start, end);
      return;
    }
  }
  uint64_t dirty = 0, known = 0;
  for (uint64_t at = start; at < end;) {
    /* Most of a mapped buffer is as it was: a whole chunk that is held and the same is passed at once. */
    if (at % CHUNK == 0 && at + CHUNK <= end && held_chunk(b, at / UNIT) && !differs(map + at, b->shadow + at, CHUNK)) {
      known += CHUNK / UNIT;
      at += CHUNK;
      continue;
    }
    uint64_t unit = at / UNIT, next = (unit + 1) * UNIT;
    uint64_t stop = next < end ? next : end;
    size_t n = (size_t)(stop - at);
    int held = valid(b, unit);
    known += held;
    if (!held || differs(map + at, b->shadow + at, n)) {
      memcpy(b->shadow + at, map + at, n);
      if (!held && at == unit * UNIT && (stop == next || stop == b->size)) mark(b, unit, 1);
      run(r, b, at, stop);
      dirty += held;
    }
    at = stop;
  }
  /* A buffer rewritten whole each time is cheaper to send than to look through. */
  uint64_t units = (end - start) / UNIT;
  if (known > units / 2 && dirty * 8 > known * 7) { if (++b->busy >= 3) { b->skip = 30; b->busy = 0; } }
  else b->busy = 0;
}

/* The part of [start, end) that no pending submit writes, to `changed`. */
static void unwritten(struct runs *r, struct ovk_buffer *b, uint64_t start, uint64_t end, uint32_t i) {
  for (; i < b->nwritten; i++) {
    const struct ovk_span *w = &b->written[i];
    if (w->start >= end || w->end <= start) continue;
    if (w->start > start) unwritten(r, b, start, w->start, i + 1);
    if (w->end >= end) return;
    start = w->end;
  }
  changed(r, b, start, end);
}

static void writes(struct ovk_buffer *b, uint64_t start, uint64_t end, uint32_t serial) {
  b->version++;
  forget(b, start, end);
  for (uint32_t i = 0; i < b->nwritten; i++) {
    struct ovk_span *w = &b->written[i];
    if (start <= w->end && end >= w->start) {
      if (start < w->start) w->start = start;
      if (end > w->end) w->end = end;
      w->serial = serial;
      return;
    }
  }
  if (b->nwritten == OVK_WRITTEN) {
    /* Too many places: the card holds all that lies between them. */
    for (uint32_t i = 0; i < b->nwritten; i++) {
      if (b->written[i].start < start) start = b->written[i].start;
      if (b->written[i].end > end) end = b->written[i].end;
    }
    b->nwritten = 0;
  }
  b->written[b->nwritten++] = (struct ovk_span){ start, end, serial };
}

static void settle(struct ovk_buffer *b) {
  uint32_t n = 0;
  for (uint32_t i = 0; i < b->nwritten; i++)
    if (!ovk_completed(b->written[i].serial)) b->written[n++] = b->written[i];
  b->nwritten = n;
}

static int host(const struct ovk_buffer *b) { return b->memory && b->memory->type == 1; }

/* The smallest and largest of `n` indices of `size` bytes; with `restart` the largest value an index can hold names none. */
static void extent(const uint8_t *at, size_t n, uint32_t size, int restart, uint32_t *low, uint32_t *high) {
  uint32_t lo = 0xffffffffu, hi = 0;
  size_t i = 0;
  if (size == 2) {
    v128_t l = wasm_i16x8_splat(-1), h = wasm_i16x8_splat(0), all = wasm_i16x8_splat(-1);
    for (; i + 8 <= n; i += 8) {
      v128_t v = wasm_v128_load(at + i * 2);
      l = wasm_u16x8_min(l, v);
      h = wasm_u16x8_max(h, restart ? wasm_v128_andnot(v, wasm_i16x8_eq(v, all)) : v);
    }
    uint16_t a[8], b[8];
    wasm_v128_store(a, l);
    wasm_v128_store(b, h);
    if (i) for (int k = 0; k < 8; k++) { if (a[k] < lo) lo = a[k]; if (b[k] > hi) hi = b[k]; }
  } else {
    v128_t l = wasm_i32x4_splat(-1), h = wasm_i32x4_splat(0), all = wasm_i32x4_splat(-1);
    for (; i + 4 <= n; i += 4) {
      v128_t v = wasm_v128_load(at + i * 4);
      l = wasm_u32x4_min(l, v);
      h = wasm_u32x4_max(h, restart ? wasm_v128_andnot(v, wasm_i32x4_eq(v, all)) : v);
    }
    uint32_t a[4], b[4];
    wasm_v128_store(a, l);
    wasm_v128_store(b, h);
    if (i) for (int k = 0; k < 4; k++) { if (a[k] < lo) lo = a[k]; if (b[k] > hi) hi = b[k]; }
  }
  for (; i < n; i++) {
    uint32_t v = 0;
    memcpy(&v, at + i * size, size);
    if (v < lo) lo = v;
    if (v > hi && !(restart && v == (size == 2 ? 0xffffu : 0xffffffffu))) hi = v;
  }
  *low = lo;
  *high = hi;
}

/* The bytes of its vertex buffer an indexed draw can read, as a plain read. Where the program's copy of the indices
 * is not what the card holds (not mapped, or written by the card), every vertex past the offset. */
static void bound(struct ovk_access *a) {
  struct ovk_buffer *x = a->index;
  uint64_t end = a->end;
  a->kind = OVK_READ;
  if (!host(x) || !x->memory->map || a->iend > x->size || a->istart >= a->iend) return;
  for (uint32_t i = 0; i < x->nwritten; i++)
    if (x->written[i].start < a->iend && x->written[i].end > a->istart) return;
  struct ovk_span_bound *s = 0;
  for (uint32_t i = 0; i < 8 && !s; i++)
    if (x->bounds[i].start == a->istart && x->bounds[i].end == a->iend && x->bounds[i].size == a->size &&
        x->bounds[i].restart == a->restart && x->bounds[i].version == x->version) s = &x->bounds[i];
  if (!s) {
    s = &x->bounds[x->next_bound++ % 8];
    *s = (struct ovk_span_bound){ a->istart, a->iend, a->size, a->restart, x->version, 0, 0 };
    extent(x->memory->map + x->offset + a->istart, (size_t)((a->iend - a->istart) / a->size), a->size, (int)a->restart, &s->low, &s->high);
  }
  if (s->low > s->high) { a->end = a->start; return; } /* only restarts */
  int64_t first = (int64_t)s->low + a->base, last = (int64_t)s->high + a->base;
  if (last < 0) return;
  uint64_t from = a->start + (uint64_t)(first > 0 ? first : 0) * a->stride, to = a->start + (uint64_t)last * a->stride + a->reach;
  a->start = from;
  a->end = to < end ? to : end;
}

static int order(const void *x, const void *y) {
  const struct ovk_access *a = x, *b = y;
  if (a->buffer != b->buffer) return a->buffer->id < b->buffer->id ? -1 : 1;
  if (a->kind != b->kind) return a->kind < b->kind ? -1 : 1;
  return a->start < b->start ? -1 : a->start > b->start;
}

static uint32_t *push(struct ovk_words *w, uint32_t n) {
  if (w->n + n > w->room) {
    size_t more = w->room ? w->room * 2 : 256;
    while (more < w->n + n) more *= 2;
    uint32_t *items = realloc(w->items, more * 4);
    if (!items) { w->failed = 1; return 0; }
    w->items = items;
    w->room = more;
  }
  w->n += n;
  return w->items + w->n - n;
}

/* Names [start, end) of `b` to be read back. With `part` only what the card changed goes over the program's bytes. */
static void readback(struct ovk_words *out, struct ovk_buffer *b, uint64_t start, uint64_t end, int part) {
  uint32_t *w = push(out, 4);
  if (!w) return;
  w[0] = b->id;
  w[1] = ovk_addr(b->memory->map + b->offset + start);
  w[2] = (uint32_t)start | (uint32_t)part;
  w[3] = (uint32_t)((end < b->size ? end : b->size) - start);
}

#define EDGED (2048u * 4) /* past so many words of readbacks a write is named whole: the display takes 4096 */

/* What a copy wrote goes back whole, but for the words it began or ended inside: the rest of such a word is the
 * program's, which it may write while the submit runs. */
static void copied(struct ovk_words *out, struct ovk_buffer *b, uint64_t from, uint64_t to) {
  uint64_t start = from & ~(uint64_t)3, end = (to + 3) & ~(uint64_t)3;
  if (out->n < EDGED) {
    if (from % 4) {
      readback(out, b, start, start + 4, 1);
      start += 4;
    }
    if (to % 4 && to < b->size && start < end) {
      end -= 4;
      readback(out, b, end, end + 4, 1);
    }
  }
  if (start < end && start < b->size) readback(out, b, start, end, 0);
}

/* Joins the runs of one buffer into one where there are too many to name. */
static void span(struct runs *r, size_t from) {
  if (r->n - from <= MAX_RUNS || pending(r->items[from].buffer, r->items[from].start, r->items[r->n - 1].end)) return;
  r->items[from].end = r->items[r->n - 1].end;
  r->n = from + 1;
}

int ovk_plan(struct ovk_access *all, size_t n, uint32_t serial, struct ovk_plan *plan) {
  struct runs up = { 0 };
  qsort(all, n, sizeof *all, order);
  /* Ranges of one buffer and kind that touch are one. */
  size_t m = 0;
  for (size_t i = 0; i < n; i++) {
    if (m && all[m - 1].buffer == all[i].buffer && all[m - 1].kind == all[i].kind && all[i].kind != OVK_INDEXED && all[i].start <= all[m - 1].end) {
      if (all[i].end > all[m - 1].end) all[m - 1].end = all[i].end;
    } else all[m++] = all[i];
  }
  size_t first = 0;
  for (size_t i = 0; i < m; i++) {
    struct ovk_access *a = &all[i];
    struct ovk_buffer *b = a->buffer;
    if (!i || all[i - 1].buffer != b) {
      settle(b);
      first = up.n;
    }
    if (!host(b)) continue;
    if (a->kind == OVK_READ) {
      if (b->memory->map) {
        unwritten(&up, b, a->start & ~(uint64_t)3, (a->end + 3) & ~(uint64_t)3, 0);
        span(&up, first);
      }
    } else if (a->kind == OVK_SOURCE) {
      /* Where the card writes the buffer, in this submit (sorted before) or one not done, the copy is the card's. */
      if (!b->memory->map) continue;
      if (b->nwritten || (i && all[i - 1].buffer == b && (all[i - 1].kind == OVK_WRITE || all[i - 1].kind == OVK_STORE))) {
        unwritten(&up, b, a->start & ~(uint64_t)3, (a->end + 3) & ~(uint64_t)3, 0);
        span(&up, first);
      } else {
        uint32_t *w = push(&plan->sources, 2);
        if (w) { w[0] = b->id; w[1] = ovk_addr(b->memory->map + b->offset); }
      }
    }
  }
  /* Indexed draws last: the indices they are bounded by have been looked through by now. */
  for (size_t i = 0; i < m; i++) {
    struct ovk_access *a = &all[i];
    if (a->kind != OVK_INDEXED || !host(a->buffer) || !a->buffer->memory->map) continue;
    bound(a);
    if (a->start >= a->end) continue;
    size_t before = up.n;
    unwritten(&up, a->buffer, a->start & ~(uint64_t)3, (a->end + 3) & ~(uint64_t)3, 0);
    span(&up, before);
  }
  /* Writes after every read: a submit's own writes do not keep its reads from being sent. */
  for (size_t i = 0, read = 0; i < m; i++) {
    struct ovk_access *a = &all[i];
    struct ovk_buffer *b = a->buffer;
    /* A buffer's reads stand first among its accesses, in order, as its writes do: one pass over both. */
    if (!i || all[i - 1].buffer != b) read = i;
    if ((a->kind != OVK_WRITE && a->kind != OVK_STORE) || !host(b)) continue;
    int mapped = b->memory->map != 0;
    if (!mapped) {
      void *unused;
      if (vkMapMemory(0, OVK_HANDLE(VkDeviceMemory, b->memory), 0, VK_WHOLE_SIZE, 0, &unused)) continue;
    }
    uint64_t start = a->start & ~(uint64_t)3, end = (a->end + 3) & ~(uint64_t)3;
    /* The words at the ends of a write that begins or ends inside one go back whole: the card gets the program's
     * bytes of them first, or the rest of each word would come back as the card last had it. */
    if (a->start % 4) unwritten(&up, b, start, start + 4 < b->size ? start + 4 : b->size, 0);
    if (a->end % 4 && a->end < b->size) unwritten(&up, b, end - 4, end < b->size ? end : b->size, 0);
    writes(b, start, end, serial);
    /* What a shader may write only in part is marked (bit 0 of the offset): the display then puts back over the
     * program's bytes those the card changed, and no other. A copy that lands there writes it all. So is a copy
     * into bytes the card was given first (rows padded past an image): what lies between stays the program's. */
    int part = a->kind == OVK_STORE;
    for (size_t k = 0; part && k < m; k++)
      if (all[k].kind == OVK_WRITE && all[k].buffer == b && all[k].start < end && all[k].end > start) part = 0;
    int given = 0;
    if (a->kind == OVK_WRITE && mapped) {
      while (all[read].buffer == b && all[read].kind == OVK_READ && all[read].end < a->end) read++;
      given = all[read].buffer == b && all[read].kind == OVK_READ && all[read].start <= a->start;
    }
    if (part || given) readback(&plan->readbacks, b, start, end, 1);
    else if (a->kind == OVK_STORE) readback(&plan->readbacks, b, start, end, 0);
    else copied(&plan->readbacks, b, a->start, a->end);
  }
  for (size_t i = 0; i < up.n; i++) {
    struct ovk_buffer *b = up.items[i].buffer;
    uint32_t *w = push(&plan->uploads, 4);
    if (!w) break;
    w[0] = b->id;
    w[1] = ovk_addr(b->memory->map + b->offset + up.items[i].start);
    w[2] = (uint32_t)up.items[i].start;
    w[3] = (uint32_t)(up.items[i].end - up.items[i].start);
  }
  int failed = up.failed || plan->uploads.failed || plan->sources.failed || plan->readbacks.failed;
  free(up.items);
  return failed ? -1 : 0;
}
