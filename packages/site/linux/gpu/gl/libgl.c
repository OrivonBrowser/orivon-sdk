/* libGL: desktop OpenGL 2.1 by gl4es over the OpenGL ES of this folder. The ES calls underneath are built under
 * other names (orivon_es_gl...), so that the program's gl... calls are gl4es's. This file is built without them. */
#include <EGL/egl.h>
#include <GL/gl.h>
#include <gl4esinit.h>
#include <pthread.h>
#include <stdlib.h>

void (*orivon_es_proc (const char *name)) (void);

static void *es (const char *name) { return (void *) orivon_es_proc (name); }

static void size (int *width, int *height) {
  EGLint w = 0, h = 0;
  eglQuerySurface (eglGetCurrentDisplay (), eglGetCurrentSurface (EGL_DRAW), EGL_WIDTH, &w);
  eglQuerySurface (eglGetCurrentDisplay (), eglGetCurrentSurface (EGL_DRAW), EGL_HEIGHT, &h);
  *width = w, *height = h;
}

static int started;

/* gl4es's state of one context (matrices, what is enabled and bound), which its own EGL layer would switch. */
void *NewGLState (void *shared_state, int es2only);
void DeleteGLState (void *state);
void ActivateGLState (void *state);

static struct known { struct known *next; void *state; const void *share; } *states;
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;

/* state: where the context now current keeps gl4es's state, NULL when none is current. */
void orivon_libgl_current (void **state, const void *share) {
  if (!state) {
    if (started) ActivateGLState (NULL);
    return;
  }
  pthread_mutex_lock (&lock);
  if (!started) {
    setenv ("LIBGL_NOBANNER", "1", 0);
    set_getprocaddress (es);
    set_getmainfbsize (size);
    initialize_gl4es ();
    started = 1;
  }
  if (!*state) {
    struct known *k = states, *made = malloc (sizeof *made);
    while (k && k->share != share) k = k->next;
    if (made) {
      *state = made->state = NewGLState (k ? k->state : NULL, 0);
      made->share = share, made->next = states, states = made;
    }
  }
  pthread_mutex_unlock (&lock);
  ActivateGLState (*state);
}

void orivon_libgl_forget (void *state) {
  pthread_mutex_lock (&lock);
  for (struct known **at = &states; *at; at = &(*at)->next)
    if ((*at)->state == state) {
      struct known *k = *at;
      *at = k->next;
      free (k);
      break;
    }
  DeleteGLState (state);
  pthread_mutex_unlock (&lock);
}

/* What gl4es has held back goes to the frame before it is shown. */
void orivon_libgl_presenting (void) {
  if (started) glFlush ();
}

void (*orivon_libgl_proc (const char *name)) (void) { return (void (*) (void)) gl4es_GetProcAddress (name); }
