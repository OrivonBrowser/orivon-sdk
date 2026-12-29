/* The driver built for this machine (tests/vk/native.sh), with the test in the place of the display. */
#include <assert.h>
#include <stdio.h>
#include "ovk.h"
#include "../ring_client.h"

/* The ring: a record is kept as it was sent, and a submit is done when the test says so. */
static uint8_t area[ORIVON_RING_DATA_AT] __attribute__((aligned(64)));
static uint32_t record[1 << 16], op, words;
static uint32_t submit[1 << 14]; /* the last OP_SUBMIT */
static int waits;
/* What the display says of a pipeline: status, how many storage buffers it writes, then each as set << 16 | binding. */
static uint32_t made[34];
static uint32_t *status(int which) { return (uint32_t *)(area + ORIVON_VK_STATUS_AT) + which; }
static void answer(uint32_t done) { *status(ORIVON_VK_STATUS_COMPLETED) = done; }

orivon_ring *orivon_ring_open(uint32_t api, const char *hello) { (void)api; (void)hello; return (orivon_ring *)area; }
void orivon_ring_close(orivon_ring *r) { (void)r; }
void *orivon_ring_begin(orivon_ring *r, uint16_t o, uint16_t flags, uint32_t bytes) { (void)r; (void)flags; op = o; words = bytes / 4; return record; }
void orivon_ring_end(orivon_ring *r) { (void)r; if (op == OP_SUBMIT) memcpy(submit, record, words * 4); }
int orivon_ring_wait(orivon_ring *r) {
  (void)r;
  memset(area + ORIVON_RING_REPLY_AT, 0, sizeof made);
  if (op == OP_COMPUTE_PIPELINE) memcpy(area + ORIVON_RING_REPLY_AT, made, sizeof made);
  return 0;
}
void orivon_ring_unlock(orivon_ring *r) { (void)r; }
const void *orivon_ring_reply(orivon_ring *r) { (void)r; return area + ORIVON_RING_REPLY_AT; }
uint32_t orivon_ring_conn(orivon_ring *r) { (void)r; return 1; }
int orivon_ring_direct(orivon_ring *r) { (void)r; return 1; }
int orivon_ring_dead(orivon_ring *r) { (void)r; return 0; }
void orivon_ring_throttle(orivon_ring *r, uint64_t ns) { (void)r; (void)ns; }
int ovk_test_wait(const void *at, int seen, long long ns) { (void)at; (void)seen; (void)ns; waits++; return 2; }

static VkDevice device;
static VkQueue queue;
static VkCommandPool pool;
static void open_device(void) {
  VkInstance instance;
  VkPhysicalDevice gpu;
  uint32_t one = 1;
  assert(!vkCreateInstance(&(VkInstanceCreateInfo){ 0 }, 0, &instance));
  assert(!vkEnumeratePhysicalDevices(instance, &one, &gpu) && one == 1);
  ovk_hello.max_buffer_mib = 64;
  assert(!vkCreateDevice(gpu, &(VkDeviceCreateInfo){ 0 }, 0, &device));
  vkGetDeviceQueue(device, 0, 0, &queue);
  assert(!vkCreateCommandPool(device, &(VkCommandPoolCreateInfo){ 0 }, 0, &pool));
}

static int failed;
#define CHECK(what, yes) do { int ok = (yes); printf("%s %s\n", ok ? "ok  " : "FAIL", what); failed |= !ok; } while (0)
