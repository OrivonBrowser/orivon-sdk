/* What access.c hands sync.c for one submit: the words of its three lists. */
struct ovk_words { uint32_t *items; size_t n, room; int failed; };
struct ovk_plan { struct ovk_words uploads, sources, readbacks; };
struct ovk_upload { struct ovk_buffer *buffer; uint64_t start, end; };
/* Sorts and joins `all` in place. -1 when out of memory. */
int ovk_plan(struct ovk_access *all, size_t n, uint32_t serial, struct ovk_plan *plan);
