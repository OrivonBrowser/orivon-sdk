/* The one queue, fences, semaphores and events. With one queue a semaphore has nothing to order. A submit is
 * sent and not answered: the display counts the submits that are done in a word the program reads (wire.h). */
#include <time.h>
#include "ovk.h"
#include "access.h"

#define CB VkCommandBuffer

#define NEW(type) struct type *self = calloc(1, sizeof *self); if (!self) return VK_ERROR_OUT_OF_HOST_MEMORY

pthread_mutex_t ovk_order = PTHREAD_MUTEX_INITIALIZER;
static uint32_t last_serial; /* of any device: the display counts what is done in one word */

#define IN_FLIGHT 8 /* submits the program may be ahead of the card */

static int reserve(struct ovk_accesses *all, const struct ovk_accesses *more) {
  if (all->n + more->n > all->room) {
    size_t room = (all->n + more->n) * 2;
    struct ovk_access *items = realloc(all->items, room * sizeof *items);
    if (!items) return -1;
    all->items = items;
    all->room = room;
  }
  if (more->n) memcpy(all->items + all->n, more->items, more->n * sizeof *more->items);
  all->n += more->n;
  return 0;
}

static void queries(CB c, uint32_t serial) {
  for (uint32_t k = 0; k < c->nqueries; k++) {
    const struct ovk_query_op *o = &c->queries[k];
    for (uint32_t q = o->first; q < o->first + o->n; q++) {
      o->pool->results[q].available = 0;
      o->pool->serial[q] = o->ended ? serial : 0;
    }
  }
}

/* The linear images the commands reach, each once, and their buffers noted as read, and as written. */
static int linear(struct ovk_list *images, struct ovk_accesses *all, uint32_t ncmd, VkCommandBuffer const *cmd) {
  images->n = 0;
  for (uint32_t k = 0; k < ncmd; k++) {
    for (uint32_t j = 0; j < cmd[k]->linear.n; j++) {
      struct ovk_image *i = cmd[k]->linear.items[j];
      if (!i->shadow) continue;
      if (ovk_add(images, i)) return -1;
      ovk_access(all, i->shadow, 0, i->shadow->size, OVK_READ);
    }
    for (uint32_t j = 0; j < cmd[k]->linear_written.n; j++) {
      struct ovk_image *i = cmd[k]->linear_written.items[j];
      if (i->shadow) ovk_access(all, i->shadow, 0, i->shadow->size, OVK_WRITE);
    }
  }
  return all->failed;
}
static int written(uint32_t ncmd, VkCommandBuffer const *cmd, const struct ovk_image *i) {
  for (uint32_t k = 0; k < ncmd; k++)
    for (uint32_t j = 0; j < cmd[k]->linear_written.n; j++)
      if (cmd[k]->linear_written.items[j] == i) return 1;
  return 0;
}
static int sent(const struct ovk_words *uploads, uint32_t buffer) {
  for (size_t k = 0; k < uploads->n; k += 4)
    if (uploads->items[k] == buffer) return 1;
  return 0;
}
static uint32_t *list(uint32_t *o, const struct ovk_stream *s) {
  o[0] = ovk_addr(s->data);
  o[1] = (uint32_t)s->bytes;
  return o + 2;
}

/* Makes and sends one OP_SUBMIT. `ovk_order` is held: serials and records go out in the same order. */
static VkResult send_submit(VkDevice d, uint32_t ncmd, VkCommandBuffer const *cmd, uint32_t serial) {
  static struct ovk_accesses all; /* under ovk_order */
  static struct ovk_list images;
  struct ovk_plan plan = { 0 };
  VkResult result = VK_ERROR_OUT_OF_HOST_MEMORY;
  all.n = 0;
  for (uint32_t k = 0; k < ncmd; k++)
    if (reserve(&all, &cmd[k]->accesses)) goto end;
  if (linear(&images, &all, ncmd, cmd)) goto end;
  if (ovk_plan(all.items, all.n, serial, &plan)) goto end;
  size_t n = 5 + plan.uploads.n + plan.sources.n + plan.readbacks.n + (ncmd + images.n * 2) * 2;
  if (n * 4 + 16 > ORIVON_RING_INLINE_MAX) { ovk_log("too many buffers or command buffers in one submit"); goto end; }
  uint32_t *w = malloc(n * 4);
  if (!w) goto end;
  w[0] = serial; w[1] = plan.uploads.n / 4; w[2] = plan.sources.n / 2; w[3] = plan.readbacks.n / 4;
  uint32_t *o = w + 5;
  const struct ovk_words *lists[3] = { &plan.uploads, &plan.sources, &plan.readbacks };
  for (int k = 0; k < 3; k++) {
    if (lists[k]->n) memcpy(o, lists[k]->items, lists[k]->n * 4);
    o += lists[k]->n;
  }
  /* Ahead of the commands, the linear images the program changed; after them, the ones they wrote. */
  uint32_t *first = o;
  for (uint32_t k = 0; k < images.n; k++) {
    struct ovk_image *i = images.items[k];
    if (sent(&plan.uploads, i->shadow->id)) o = list(o, &i->up);
  }
  for (uint32_t k = 0; k < ncmd; k++) {
    o = list(o, &cmd[k]->stream);
    queries(cmd[k], serial);
    for (uint32_t j = 0; j < cmd[k]->nevents; j++) cmd[k]->events[j].event->pending = cmd[k]->events[j].set, cmd[k]->events[j].event->serial = serial;
  }
  for (uint32_t k = 0; k < images.n; k++) {
    struct ovk_image *i = images.items[k];
    if (written(ncmd, cmd, i)) o = list(o, &i->down);
  }
  w[4] = (uint32_t)(o - first) / 2;
  ovk_send(OP_SUBMIT, w, (uint32_t)(o - w));
  free(w);
  result = VK_SUCCESS;
end:
  (void)d;
  free(plan.uploads.items);
  free(plan.sources.items);
  free(plan.readbacks.items);
  return result;
}

OVK VkResult VKAPI_CALL vkQueueSubmit(VkQueue queue, uint32_t n, const VkSubmitInfo *submits, VkFence fence) {
  VkDevice d = queue->device;
  struct ovk_fence *f = OVK_OBJECT(ovk_fence, fence);
  uint32_t total = 0;
  for (uint32_t k = 0; k < n; k++) total += submits[k].commandBufferCount;
  if (!total && !f) return ovk_lost() ? VK_ERROR_DEVICE_LOST : VK_SUCCESS; /* one queue: semaphores order nothing */
  VkCommandBuffer *all = malloc((total + 1) * sizeof *all);
  if (!all) return VK_ERROR_OUT_OF_HOST_MEMORY;
  total = 0;
  for (uint32_t k = 0; k < n; k++)
    for (uint32_t j = 0; j < submits[k].commandBufferCount; j++) all[total++] = submits[k].pCommandBuffers[j];
  if (d->serial > IN_FLIGHT) ovk_wait(d->serial - IN_FLIGHT, UINT64_MAX);
  pthread_mutex_lock(&ovk_order);
  uint32_t serial = last_serial + 1;
  if (!serial) serial = 1;
  VkResult r = send_submit(d, total, all, serial);
  if (!r) {
    d->serial = last_serial = serial;
    if (f) { f->state = OVK_PENDING; f->serial = serial; }
  }
  pthread_mutex_unlock(&ovk_order);
  free(all);
  return !r && ovk_lost() ? VK_ERROR_DEVICE_LOST : r;
}

OVK VkResult VKAPI_CALL vkQueueWaitIdle(VkQueue q) { return ovk_wait(q->device->serial, UINT64_MAX); }
OVK VkResult VKAPI_CALL vkDeviceWaitIdle(VkDevice d) { return ovk_wait(d->serial, UINT64_MAX); }

/* Fences are the program's own: each names the submit it waits for. */
static int signaled(struct ovk_fence *f) {
  if (f->state == OVK_PENDING && ovk_completed(f->serial)) f->state = OVK_SIGNALED;
  return f->state == OVK_SIGNALED;
}
OVK VkResult VKAPI_CALL vkCreateFence(VkDevice d, const VkFenceCreateInfo *i, const VkAllocationCallbacks *a, VkFence *out) {
  (void)d; (void)a;
  NEW(ovk_fence);
  self->state = i->flags & VK_FENCE_CREATE_SIGNALED_BIT ? OVK_SIGNALED : OVK_UNSIGNALED;
  *out = OVK_HANDLE(VkFence, self);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroyFence(VkDevice d, VkFence fence, const VkAllocationCallbacks *a) {
  (void)d; (void)a;
  free(OVK_OBJECT(ovk_fence, fence));
}
OVK VkResult VKAPI_CALL vkResetFences(VkDevice d, uint32_t n, const VkFence *fences) {
  (void)d;
  for (uint32_t k = 0; k < n; k++) OVK_OBJECT(ovk_fence, fences[k])->state = OVK_UNSIGNALED;
  return VK_SUCCESS;
}
OVK VkResult VKAPI_CALL vkGetFenceStatus(VkDevice d, VkFence fence) {
  (void)d;
  struct ovk_fence *f = OVK_OBJECT(ovk_fence, fence);
  if (ovk_lost()) return VK_ERROR_DEVICE_LOST;
  return signaled(f) ? VK_SUCCESS : VK_NOT_READY;
}

static uint64_t now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return (uint64_t)t.tv_sec * 1000000000u + t.tv_nsec;
}

OVK VkResult VKAPI_CALL vkWaitForFences(VkDevice d, uint32_t n, const VkFence *fences, VkBool32 all, uint64_t timeout) {
  (void)d;
  uint64_t start = 0;
  for (;;) {
    uint32_t done = 0, first = 0;
    int pending = 0, idle = 0;
    for (uint32_t k = 0; k < n; k++) {
      struct ovk_fence *f = OVK_OBJECT(ovk_fence, fences[k]);
      if (signaled(f)) { done++; continue; }
      if (f->state != OVK_PENDING) { idle = 1; continue; }
      /* One queue completes in order: all wants the last, any wants the first. */
      if (!pending || (int32_t)(f->serial - first) * (all ? 1 : -1) > 0) first = f->serial;
      pending = 1;
    }
    if (ovk_lost()) return VK_ERROR_DEVICE_LOST;
    if (done == n || (!all && done)) return VK_SUCCESS;
    if (!timeout) return VK_TIMEOUT;
    if (!start) start = now();
    uint64_t gone = now() - start;
    if (gone >= timeout) return VK_TIMEOUT;
    uint64_t left = timeout - gone;
    /* A fence nothing was submitted with yet may be given to a submit by another thread. */
    if (idle) left = left < 1000000 ? left : 1000000;
    if (pending) {
      if (ovk_wait(first, left) == VK_ERROR_DEVICE_LOST) return VK_ERROR_DEVICE_LOST;
    } else ovk_pause(left);
  }
}

struct ovk_semaphore { int unused; };
OVK VkResult VKAPI_CALL vkCreateSemaphore(VkDevice d, const VkSemaphoreCreateInfo *i, const VkAllocationCallbacks *a, VkSemaphore *out) {
  (void)d; (void)i; (void)a;
  NEW(ovk_semaphore);
  *out = OVK_HANDLE(VkSemaphore, self);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroySemaphore(VkDevice d, VkSemaphore s, const VkAllocationCallbacks *a) { (void)d; (void)a; free(OVK_OBJECT(ovk_semaphore, s)); }

OVK VkResult VKAPI_CALL vkCreateEvent(VkDevice d, const VkEventCreateInfo *i, const VkAllocationCallbacks *a, VkEvent *out) {
  (void)d; (void)i; (void)a;
  NEW(ovk_event);
  *out = OVK_HANDLE(VkEvent, self);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroyEvent(VkDevice d, VkEvent e, const VkAllocationCallbacks *a) { (void)d; (void)a; free(OVK_OBJECT(ovk_event, e)); }
OVK VkResult VKAPI_CALL vkGetEventStatus(VkDevice d, VkEvent e) {
  (void)d;
  struct ovk_event *event = OVK_OBJECT(ovk_event, e);
  /* A program polls this: an event of a submit that failed would be polled for ever. */
  if (ovk_lost()) return VK_ERROR_DEVICE_LOST;
  if (event->serial && ovk_completed(event->serial)) event->set = event->pending, event->serial = 0;
  return event->set ? VK_EVENT_SET : VK_EVENT_RESET;
}
static void set_now(VkEvent e, int set) {
  struct ovk_event *event = OVK_OBJECT(ovk_event, e);
  event->serial = 0;
  event->set = set;
}
OVK VkResult VKAPI_CALL vkSetEvent(VkDevice d, VkEvent e) { (void)d; set_now(e, 1); return VK_SUCCESS; }
OVK VkResult VKAPI_CALL vkResetEvent(VkDevice d, VkEvent e) { (void)d; set_now(e, 0); return VK_SUCCESS; }
void ovk_event_note(VkCommandBuffer c, struct ovk_event *event, int set) {
  if (c->nevents == c->event_room) {
    uint32_t more = c->event_room ? c->event_room * 2 : 8;
    struct ovk_event_op *ops = more <= 1u << 16 ? realloc(c->events, more * sizeof *ops) : 0;
    if (!ops) { c->stream.failed = 1; return; }
    c->events = ops;
    c->event_room = more;
  }
  c->events[c->nevents++] = (struct ovk_event_op){ event, set };
}
OVK void VKAPI_CALL vkCmdSetEvent(VkCommandBuffer c, VkEvent e, VkPipelineStageFlags s) { (void)s; ovk_event_note(c, OVK_OBJECT(ovk_event, e), 1); }
OVK void VKAPI_CALL vkCmdResetEvent(VkCommandBuffer c, VkEvent e, VkPipelineStageFlags s) { (void)s; ovk_event_note(c, OVK_OBJECT(ovk_event, e), 0); }
/* One queue runs in order, so a wait in it has nothing to do; one for the host to set the event is not carried. */
OVK void VKAPI_CALL vkCmdWaitEvents(VkCommandBuffer c, uint32_t n, const VkEvent *e, VkPipelineStageFlags a, VkPipelineStageFlags b,
    uint32_t m, const VkMemoryBarrier *mb, uint32_t nb, const VkBufferMemoryBarrier *bb, uint32_t ni, const VkImageMemoryBarrier *ib) {
  (void)c; (void)n; (void)e; (void)a; (void)b; (void)m; (void)mb; (void)nb; (void)bb; (void)ni; (void)ib;
}

