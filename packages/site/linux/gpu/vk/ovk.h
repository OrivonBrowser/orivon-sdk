/* The driver's own types. A handle is a pointer to one of these. */
#ifndef ORIVON_VK_OVK_H
#define ORIVON_VK_OVK_H
#define VK_USE_PLATFORM_WAYLAND_KHR
#include <pthread.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <vulkan/vulkan.h>
#include "../ring.h"
#include "wire.h"

#define OVK __attribute__((visibility("default")))
#define OVK_MAX_SETS 4
#define OVK_PUSH_BYTES 128
#define OVK_MAX_VERTEX_BUFFERS 8
#define OVK_HANDLE(type, object) ((type)(uintptr_t)(object))
#define OVK_OBJECT(type, handle) ((struct type *)(uintptr_t)(handle))

/* A dispatchable handle begins with this word, as the loader's interface asks. */
#define OVK_MAGIC 0x01CDC0DEu

struct ovk_stream { uint8_t *data; size_t bytes, room; int failed; };
struct ovk_list { void **items; uint32_t n, room; };

#define OVK_GPUS 2
struct VkPhysicalDevice_T { uintptr_t magic; struct VkInstance_T *instance; uint32_t index; const struct orivon_vk_hello *hello; };
struct VkInstance_T { uintptr_t magic; struct VkPhysicalDevice_T gpus[OVK_GPUS]; };
struct VkQueue_T { uintptr_t magic; struct VkDevice_T *device; };
struct VkDevice_T {
  uintptr_t magic;
  struct VkQueue_T queue;
  uint32_t serial;            /* of its last submit */
  VkPhysicalDevice gpu;
  uint32_t id;
  uint8_t swapchain, maintenance1; /* the extensions it was made with */
};

struct ovk_memory { uint8_t *map; VkDeviceSize size; uint32_t type; int mapped; };
struct ovk_span { uint64_t start, end; uint32_t serial; };
#define OVK_WRITTEN 8
struct ovk_buffer {
  uint32_t id;
  VkDeviceSize size, offset;
  VkBufferUsageFlags usage;
  struct ovk_memory *memory;
  /* What the card writes and submits that are not done yet hold: the program's copy of it is stale. */
  struct ovk_span written[OVK_WRITTEN];
  uint32_t nwritten;
  /* What the display's buffer holds, for the units that are valid (access.c). */
  uint8_t *shadow;
  uint32_t *valid;
  uint32_t busy, skip; /* compares that found nearly all changed, and submits left to send without comparing */
  /* Counts the times bytes of this buffer were sent or written by the card: what was read from them holds until it moves. */
  uint32_t version;
  /* As an index buffer: the smallest and largest index of the ranges drawn lately. */
  struct ovk_span_bound { uint64_t start, end; uint32_t size, restart, version, low, high; } bounds[8];
  uint32_t next_bound;
};
/* A linear image is the card's texture and, beside it, a buffer in the program's memory with rows `pitch` bytes apart;
 * a submit copies the one into the other where it needs it (linear.c). */
struct ovk_image {
  uint32_t id; VkImageCreateInfo info;
  uint32_t pitch;               /* 0: not linear */
  struct ovk_buffer *shadow;    /* a linear image bound to the program's memory */
  struct ovk_stream up, down;   /* the copies, as the commands a submit adds */
};
struct ovk_view { uint32_t id; struct ovk_image *image; VkFormat format; VkImageSubresourceRange range; };
struct ovk_buffer_view { uint32_t id; struct ovk_buffer *buffer; uint64_t offset, range; };
struct ovk_object { uint32_t id; }; /* sampler, shader, layout, pipeline layout */
/* Bindings are kept in the order of their numbers; `first` is where a binding's elements begin in a set. */
struct ovk_set_layout { uint32_t id, n, total; VkDescriptorSetLayoutBinding *bindings; uint32_t *first; };
struct ovk_pipeline_layout { uint32_t id; };
/* One element of one binding: the record that wrote it, sent again by a copy, and the bytes it reaches. */
struct ovk_set_entry { uint32_t words[11]; struct ovk_buffer *buffer; uint64_t offset, range; int written; struct ovk_image *image; };
struct ovk_set { uint32_t id; struct ovk_set_layout *layout; struct ovk_set_entry *entries; struct ovk_pool *pool; };
struct ovk_pool { struct ovk_list sets; };
#define OVK_MAX_BINDINGS 16
#define OVK_STORES 32       /* storage buffers a pipeline's shaders write, past which all count as written */
#define OVK_BOUND_STORES 32 /* storage buffers bound at once, for one kind of pipeline */
struct ovk_pipeline {
  uint32_t id;
  VkPipelineBindPoint point;
  /* Of each vertex binding: the stride (0 where the whole rest may be read), how far past it an attribute
   * reaches, and whether it steps by instance. */
  uint32_t stride[OVK_MAX_BINDINGS], reach[OVK_MAX_BINDINGS], instanced;
  uint32_t strip; /* the largest index of a strip restarts it and names no vertex */
  /* The storage buffers its shaders write, as (set << 16 | binding), told by the translator. */
  uint32_t nstores, stores[OVK_STORES];
  int stores_all;
};
/* A storage buffer bound at a set: it is written once a pipeline that writes it draws or dispatches. */
struct ovk_bound_store { uint32_t place; int noted; struct ovk_buffer *buffer; uint64_t start, end; };
struct ovk_shader { uint32_t id; };
struct ovk_pass_sub { uint32_t ncolor; uint32_t color[8], resolve[8], depth, depth_resolve, ninput, input[8]; int depth_read_only /* 1: the depth, 2: the stencil */; };
struct ovk_pass {
  uint32_t nattach, nsub;
  VkAttachmentDescription *attach;
  struct ovk_pass_sub *subs;
};
struct ovk_framebuffer { uint32_t n, width, height, layers; struct ovk_view **views; int imageless; };
enum ovk_fence_state { OVK_UNSIGNALED, OVK_PENDING, OVK_SIGNALED };
struct ovk_fence { enum ovk_fence_state state; uint32_t serial; };

struct ovk_query_pool { uint32_t id, n; struct ovk_query_result *results; uint32_t *serial; };
struct ovk_query_op { struct ovk_query_pool *pool; uint32_t first, n, ended; };

/* What a command buffer's commands read and write of buffers, resolved to the program's memory at submit. */
enum ovk_access_kind { OVK_READ, OVK_WRITE, OVK_STORE /* written by a shader, perhaps only in part */, OVK_SOURCE /* read by the display from the program's memory */,
  OVK_INDEXED /* vertices an indexed draw reads: which, its indices say at submit */ };
struct ovk_access {
  struct ovk_buffer *buffer; uint64_t start, end; uint32_t kind;
  /* OVK_INDEXED: [istart, iend) of `index`, `size` bytes each; vertex `base` + i lies at start + (base + i) * stride. */
  struct ovk_buffer *index; uint64_t istart, iend; int32_t base; uint32_t stride, reach, size, restart;
};
struct ovk_accesses { struct ovk_access *items; size_t n, room; int failed; };

/* An event a command buffer sets or resets: the program reads it so once the submit is done. `pending` is the
 * value a submit of serial `serial` leaves. */
struct ovk_event { int set, pending; uint32_t serial; };
struct ovk_event_op { struct ovk_event *event; int set; };

struct VkCommandBuffer_T {
  uintptr_t magic;
  struct VkDevice_T *device;
  struct ovk_stream stream;
  struct ovk_accesses accesses;
  struct ovk_query_op *queries; /* resets and ends, applied at submit */
  uint32_t nqueries, query_room;
  struct ovk_event_op *events;
  uint32_t nevents, event_room;
  /* Bound state, for what a draw reads. */
  const struct ovk_pipeline *graphics, *compute;
  struct ovk_bound_store stored[2][OVK_BOUND_STORES];
  uint32_t nstored[2];
  struct { struct ovk_buffer *buffer; uint64_t offset; } vertex[OVK_MAX_BINDINGS], index;
  uint32_t index_bytes;
  /* The render pass being recorded. */
  struct ovk_pass *pass;
  struct ovk_framebuffer *framebuffer;
  struct ovk_view **pass_views;
  VkClearValue *clears;
  uint32_t nclears, subpass;
  VkRect2D area;
  struct ovk_pool_cmd *pool;
  struct ovk_list linear, linear_written; /* linear images the commands reach, and those they write */
};
struct ovk_pool_cmd { struct ovk_list buffers; };
void ovk_event_note(struct VkCommandBuffer_T *c, struct ovk_event *event, int set);

/* sync.c: held around a submit or a present. The ring is one for all devices, and so are the counts of both. */
extern pthread_mutex_t ovk_order;

/* link.c */
void ovk_log(const char *fmt, ...) __attribute__((format(printf, 1, 2)));
void ovk_once(int *said, const char *what);
#define OVK_UNSUPPORTED(what) do { static int said; ovk_once(&said, what); } while (0)
int ovk_ring_open(void); /* 0 once the display answered; safe to call again */
void ovk_throttle(uint64_t timeout_ns); /* slows a swapchain nobody sees, to one image a second */
int ovk_features_offered(VkPhysicalDevice gpu, const VkDeviceCreateInfo *info);
uint32_t ovk_new_id(void);
uint32_t ovk_conn(void); /* the high half of this program's frame tokens */
/* Waits until the display has done every record: before what would end the program's say in them. */
void ovk_flush(void);
/* An asynchronous record: `n` words. */
void ovk_send(uint16_t op, const uint32_t *words, uint32_t n);
/* A call: waits for the display, whose answer is the first `reply_bytes` of the reply area. */
VkResult ovk_call(uint16_t op, const uint32_t *words, uint32_t n, void *reply, size_t reply_bytes);
/* Waits until the submit `serial` is done: VK_SUCCESS, VK_TIMEOUT or VK_ERROR_DEVICE_LOST. */
VkResult ovk_wait(uint32_t serial, uint64_t timeout_ns);
int ovk_completed(uint32_t serial); /* without waiting */
void ovk_pause(uint64_t ns); /* at most a millisecond */
int ovk_lost(void);

/* access.c */
void ovk_access(struct ovk_accesses *a, struct ovk_buffer *b, uint64_t start, uint64_t end, enum ovk_access_kind kind);
void ovk_access_indexed(struct ovk_accesses *a, const struct ovk_access *draw);
void ovk_buffer_free(struct ovk_buffer *b);

/* linear.c */
void ovk_bound(const void *owner, const struct ovk_memory *memory, VkDeviceSize offset, VkDeviceSize size);
void ovk_unbound(const void *what);
void ovk_linear_bind(struct ovk_image *image, struct ovk_memory *memory, VkDeviceSize offset);
void ovk_linear_free(struct ovk_image *image);
void ovk_linear_touch(VkCommandBuffer c, struct ovk_image *image, int writes);

/* stream.c */
void ovk_put(struct ovk_stream *s, uint16_t op, const uint32_t *words, uint32_t n, const void *extra, size_t extra_bytes);
int ovk_add(struct ovk_list *l, void *item); /* once each */
void ovk_remove(struct ovk_list *l, const void *item);
void ovk_clear(struct ovk_list *l);

/* instance.c */
extern struct orivon_vk_hello ovk_hello;
uint32_t ovk_format_bytes(VkFormat format);
int ovk_one_sample(VkFormat format);
VkFormatFeatureFlags ovk_format_features(uint32_t features, VkFormat format, int buffer); /* HELLO_ bits of the card */
uint32_t ovk_vertex_format_bytes(VkFormat format);
VkFormatFeatureFlags ovk_linear_features(uint32_t features, VkFormat format);

/* What a physical device's card can do; the card of the device last made where there is none to name. */
static inline const struct orivon_vk_hello *ovk_of(VkPhysicalDevice gpu) { return gpu && gpu->hello ? gpu->hello : &ovk_hello; }

/* loader.c */
PFN_vkVoidFunction ovk_proc(const char *name);
PFN_vkVoidFunction ovk_export(const char *name);

static inline void ovk_u64(uint32_t *words, uint64_t v) { words[0] = (uint32_t)v; words[1] = (uint32_t)(v >> 32); }
static inline uint32_t ovk_addr(const void *p) { return (uint32_t)(uintptr_t)p; }
#endif
