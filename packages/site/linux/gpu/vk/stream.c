/* A command buffer's records, and the small lists beside them. */
#include "ovk.h"

void ovk_put(struct ovk_stream *s, uint16_t op, const uint32_t *words, uint32_t n, const void *extra, size_t extra_bytes) {
  size_t bytes = (sizeof(struct orivon_record) + n * 4 + extra_bytes + 7) & ~(size_t)7;
  if (s->failed) return;
  if (s->bytes + bytes > s->room) {
    size_t more = s->room ? s->room * 2 : 4096;
    while (more < s->bytes + bytes) more *= 2;
    uint8_t *data = bytes < (1u << 26) && more < (1u << 28) ? realloc(s->data, more) : 0;
    if (!data) { s->failed = 1; return; }
    s->data = data;
    s->room = more;
  }
  struct orivon_record r = { op, 0, (uint32_t)bytes };
  uint8_t *at = s->data + s->bytes;
  memset(at, 0, bytes);
  memcpy(at, &r, sizeof r);
  if (n) memcpy(at + sizeof r, words, n * 4);
  if (extra_bytes) memcpy(at + sizeof r + n * 4, extra, extra_bytes);
  s->bytes += bytes;
}

int ovk_add(struct ovk_list *l, void *item) {
  for (uint32_t i = l->n; i--;) if (l->items[i] == item) return 0;
  if (l->n == l->room) {
    uint32_t more = l->room ? l->room * 2 : 8;
    void **items = realloc(l->items, more * sizeof *items);
    if (!items) return -1;
    l->items = items;
    l->room = more;
  }
  l->items[l->n++] = item;
  return 0;
}
void ovk_remove(struct ovk_list *l, const void *item) {
  for (uint32_t i = 0; i < l->n; i++)
    if (l->items[i] == item) { l->items[i] = l->items[--l->n]; return; }
}
void ovk_clear(struct ovk_list *l) {
  free(l->items);
  memset(l, 0, sizeof *l);
}
