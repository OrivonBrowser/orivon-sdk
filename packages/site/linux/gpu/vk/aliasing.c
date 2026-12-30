/* Each buffer and image is a resource of its own on the card: two bound to the same bytes of one memory do not see
 * each other's writes. A program that aliases memory is told so once. */
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include "ovk.h"

struct range { const void *owner; const struct ovk_memory *memory; VkDeviceSize start, end; };
static struct range *ranges;
static size_t count, room;
static int said;
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;

void ovk_bound(const void *owner, const struct ovk_memory *memory, VkDeviceSize offset, VkDeviceSize size) {
  pthread_mutex_lock(&lock);
  /* Every bind looks through what is bound: past some thousands the looking costs more than the line is worth. */
  if (count >= 4096) said = 1;
  for (size_t i = 0; !said && i < count; i++)
    if (ranges[i].memory == memory && offset < ranges[i].end && ranges[i].start < offset + size) {
      fprintf(stderr, "orivon vulkan: memory aliasing: two resources bound to the same memory do not share its bytes\n");
      said = 1;
    }
  if (!said && count == room) {
    size_t more = room ? room * 2 : 64;
    struct range *grown = realloc(ranges, more * sizeof *ranges);
    if (grown) { ranges = grown; room = more; }
  }
  if (!said && count < room) ranges[count++] = (struct range){ owner, memory, offset, offset + size };
  /* Once nothing more is looked for, nothing is kept: a destroy has no list to go through. */
  if (said) { free(ranges); ranges = 0; count = room = 0; }
  pthread_mutex_unlock(&lock);
}

/* A resource destroyed, or a memory freed. */
void ovk_unbound(const void *what) {
  pthread_mutex_lock(&lock);
  for (size_t i = 0; i < count;)
    if (ranges[i].owner == what || ranges[i].memory == what) ranges[i] = ranges[--count];
    else i++;
  pthread_mutex_unlock(&lock);
}
