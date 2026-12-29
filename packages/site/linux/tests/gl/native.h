/* The OpenGL ES library built for this machine (native.sh), with the test in the place of the ring. */
#include <assert.h>
#include <stdio.h>
#include <string.h>
#include "egl.h"

static uint32_t record[1 << 18];
static uint32_t answer[1 << 14] = { 1 };
orivon_ring *orivon_ring_open (uint32_t api, const char *hello) { (void) api; (void) hello; return (orivon_ring *) record; }
void orivon_ring_close (orivon_ring *r) { (void) r; }
void *orivon_ring_begin (orivon_ring *r, uint16_t op, uint16_t flags, uint32_t bytes) { (void) r, (void) op, (void) flags; assert (bytes <= sizeof record); return record; }
void orivon_ring_end (orivon_ring *r) { (void) r; }
int orivon_ring_wait (orivon_ring *r) { (void) r; return 0; }
void orivon_ring_unlock (orivon_ring *r) { (void) r; }
const void *orivon_ring_reply (orivon_ring *r) { (void) r; return answer; }
uint32_t orivon_ring_conn (orivon_ring *r) { (void) r; return 1; }
int orivon_ring_direct (orivon_ring *r) { (void) r; return 1; }
int orivon_ring_dead (orivon_ring *r) { return !r; }
void orivon_ring_throttle (orivon_ring *r, uint64_t ns) { (void) r, (void) ns; }
uint32_t orivon_ring_take_error (orivon_ring *r) { (void) r; return 0; }
void orivon_ring_ask_errors (orivon_ring *r) { (void) r; }

static int failed;
#define CHECK(what, yes) do { int ok = (yes); printf ("%s %s\n", ok ? "ok  " : "FAIL", what); failed |= !ok; } while (0)

static EGLContext context (EGLDisplay d, int major, int minor) {
  return eglCreateContext (d, NULL, EGL_NO_CONTEXT, (EGLint[]) { EGL_CONTEXT_MAJOR_VERSION, major, EGL_CONTEXT_MINOR_VERSION, minor, EGL_NONE });
}

