/* What the OpenGL ES and EGL libraries know of themselves: everything here answers without asking the Worker. */
#ifndef ORIVON_GL_INTERNAL_H
#define ORIVON_GL_INTERNAL_H
#include <pthread.h>
#include <GLES3/gl3.h>
#include <stdint.h>
#include "../ring_client.h"
#include "gen/ops.h"
#include "get-kinds.h"

#define ORIVON_ATTRIBS 16
/* Object names the library takes for itself, a context's own: the buffers that client-side arrays are uploaded through. */
#define ORIVON_STREAM_ARRAY 0x7fff0000u
#define ORIVON_STREAM_ELEMENTS 0x7fff0100u
#define ORIVON_NULL_DATA 0xffffffffu

struct orivon_attrib {
  GLboolean enabled, normalized, integer;
  GLint size;
  GLenum type;
  GLsizei stride;
  const void *pointer;
  GLuint buffer, divisor;
};
struct orivon_vao {
  GLuint id, element;
  struct orivon_attrib attrib[ORIVON_ATTRIBS];
  struct orivon_vao *next;
};
struct orivon_buffer {
  GLuint id;
  GLsizeiptr size;
  GLenum usage;
  uint8_t *shadow; /* element buffers only: the highest index of a draw with client arrays is read here */
  uint8_t *map;
  GLintptr map_offset;
  GLsizeiptr map_length;
  GLbitfield map_access;
  const void *mapper; /* the context that mapped it: another that deletes the buffer leaves it the memory */
  struct orivon_buffer *next;
};
struct orivon_location {
  uint32_t kind; /* GET_UNIFORM_LOCATION or GET_ATTRIB_LOCATION */
  GLuint program;
  GLint location;
  struct orivon_location *next;
  char name[];
};
struct orivon_left { struct orivon_left *next; void *memory; };
/* What contexts that share objects share. */
struct orivon_share {
  int refs;
  uint32_t used[IS_SYNC + 1];    /* the last name given of each kind that is shared */
  struct orivon_buffer *buffers[64];
  struct orivon_location *locations[64];
  struct orivon_name *names[64]; /* what kept.c knows of a name */
  struct orivon_left *left;      /* mappings another context ended: the pointer their own context has stays good */
  uint32_t links;                /* moved on by every link and delete of a program: a location asked before one is not kept */
  uint32_t fb_generation;        /* moved on by every call that can change a framebuffer's completeness */
};
/* The one lock of what contexts share: the lists, and every field of what is in them. A thread that deletes a buffer frees it
 * under another that fills it, so the lock is held as long as a pointer from a list is used. It is taken before a
 * record's lock (core.c), never within one. */
extern pthread_mutex_t orivon_gl_names;
static inline void orivon_gl_shared_lock (void) { pthread_mutex_lock (&orivon_gl_names); }
static inline void orivon_gl_shared_unlock (void) { pthread_mutex_unlock (&orivon_gl_names); }
/* What the program's calls said of a name (kept.c): a texture's target, that a program is linked, that a fence is one. */
struct orivon_name {
  uint32_t kind; /* IS_TEXTURE, IS_PROGRAM or IS_SYNC */
  GLuint id;
  GLenum known;
  struct orivon_name *next;
};
#define ORIVON_UNITS 32
#define ORIVON_KEPT 72
/* What the program's own calls determine of the context's state, answered here (kept.c). */
struct orivon_kept {
  struct { GLenum pname; int n; double v[4]; } at[ORIVON_KEPT];
  int count;
  GLuint texture[ORIVON_UNITS][4], sampler[ORIVON_UNITS];
  struct { GLuint name; uint32_t generation, draw; GLenum status; } status[8];
  int status_at;
};
struct orivon_pixels {
  GLint alignment, row_length, skip_rows, skip_pixels, image_height, skip_images;
};
struct orivon_context {
  uint32_t id, draw, read; /* context and surfaces, as the Worker numbers them */
  int version;             /* 2 or 3, as the program asked */
  uint32_t used[IS_SYNC + 1]; /* the last name given of each kind that is the context's own */
  struct orivon_share *share;
  struct orivon_vao default_vao, *vaos, *vao;
  GLuint array_buffer, copy_read, copy_write, pack_buffer, unpack_buffer, uniform_buffer, feedback_buffer;
  struct orivon_pixels pack, unpack;
  struct orivon_kept kept;
  GLenum error;
  int dirty; /* a record went that may have left an error in the Worker */
  int doubt; /* and one that a program may be asking about: it made something, or its arguments were odd */
  int presenting; /* a frame of a window has been shown: errors of a running frame are looked for at each swap */
  char *extensions, *version_string;
  const char *extension_list[64];
  int extension_count;
};

extern __thread struct orivon_context *orivon_gl_ctx;
extern orivon_ring *orivon_gl_ring;
orivon_ring *orivon_gl_connect (void);
uint32_t orivon_gl_name (uint32_t kind); /* a new name of that kind (IS_BUFFER...) in the current context */
void orivon_gl_name_used (uint32_t kind, GLuint name);
void orivon_gl_forget (struct orivon_context *ctx);

/* A record of the current context: NULL when there is none. End it with orivon_gl_end, or wait and orivon_gl_done. */
uint32_t *orivon_gl_record (uint16_t op, uint32_t bytes);
uint32_t *orivon_gl_record_sync (uint16_t op, uint32_t bytes);
/* A record of the display's own (surfaces, contexts), whatever is current. */
uint32_t *orivon_gl_record_plain (uint16_t op, uint16_t flags, uint32_t bytes);
void orivon_gl_end (void);
int orivon_gl_wait (void); /* 0 when answered */
void orivon_gl_done (void);
const void *orivon_gl_reply (void);

/* `n` words, then data: in the record, or read from the program's memory while the call waits. */
size_t orivon_gl_reach (const void *from); /* bytes from there to the end of the program's memory */
void orivon_gl_send (uint16_t op, const uint32_t *words, int n, const void *data, size_t bytes);
/* A Get record. The numbers of the answer go to `out` (at most `max`), its text to `text`. Answers the count of
 * numbers, or -1. */
int orivon_gl_get (uint32_t kind, uint32_t a, uint32_t b, uint32_t c, const void *data, size_t bytes, double *out, int max, char *text, int text_max);
void orivon_gl_error (GLenum error);
int orivon_gl_limit (GLenum pname); /* one of the limits that never change (query.c) */
void orivon_gl_say_once (int *said, const char *what);

/* The buffer of a name. The shared lock is held by the caller, before and as long as the answer is used. */
struct orivon_buffer *orivon_gl_buffer (GLuint id, int make);
void orivon_gl_unmap (struct orivon_buffer *b); /* ends its mapping, under the shared lock too */
GLuint *orivon_gl_binding (GLenum target);
int orivon_gl_type_size (GLenum type);
size_t orivon_gl_image_bytes (const struct orivon_pixels *p, int width, int height, int depth, GLenum format, GLenum type);
void orivon_gl_forget_locations (GLuint program);

void orivon_gl_kept_start (struct orivon_context *c);
/* The kept values of a pname: their count, or -1 where the display is to be asked. */
int orivon_gl_kept_get (GLenum pname, double *v);
extern void (*orivon_gl_first_draw) (void);
int orivon_gl_kept_is_cap (GLenum pname);
/* What the display answered for a pname that only calls of kept.c change. */
void orivon_gl_kept_learn (GLenum pname, const double *v, int n);
void orivon_gl_kept_deleted (uint32_t kind, GLuint name);
/* What is known of a name, 0 for nothing; setting 0 forgets it. */
GLenum orivon_gl_known (uint32_t kind, GLuint id);
void orivon_gl_know (uint32_t kind, GLuint id, GLenum known);

void orivon_gl_track_BindBuffer (GLenum target, GLuint buffer);
void orivon_gl_track_BindBufferBase (GLenum target, GLuint index, GLuint buffer);
void orivon_gl_track_BindBufferRange (GLenum target, GLuint index, GLuint buffer, GLintptr offset, GLsizeiptr size);
void orivon_gl_track_BindVertexArray (GLuint array);
void orivon_gl_track_BindFramebuffer (GLenum target, GLuint framebuffer);
void orivon_gl_track_BindTexture (GLenum target, GLuint texture);
void orivon_gl_track_BindRenderbuffer (GLenum target, GLuint renderbuffer);
void orivon_gl_track_PixelStorei (GLenum pname, GLint param);
void orivon_gl_track_VertexAttribDivisor (GLuint index, GLuint divisor);
void orivon_gl_track_EnableVertexAttribArray (GLuint index);
void orivon_gl_track_DisableVertexAttribArray (GLuint index);
void orivon_gl_track_LinkProgram (GLuint program);
void orivon_gl_track_Enable (GLenum cap);
void orivon_gl_track_Disable (GLenum cap);
void orivon_gl_track_Viewport (GLint x, GLint y, GLsizei width, GLsizei height);
void orivon_gl_track_Scissor (GLint x, GLint y, GLsizei width, GLsizei height);
void orivon_gl_track_ColorMask (GLboolean r, GLboolean g, GLboolean b, GLboolean a);
void orivon_gl_track_ClearColor (GLfloat r, GLfloat g, GLfloat b, GLfloat a);
void orivon_gl_track_ClearDepthf (GLfloat d);
void orivon_gl_track_ClearStencil (GLint s);
void orivon_gl_track_BlendColor (GLfloat r, GLfloat g, GLfloat b, GLfloat a);
void orivon_gl_track_BlendFunc (GLenum src, GLenum dst);
void orivon_gl_track_BlendFuncSeparate (GLenum srgb, GLenum drgb, GLenum salpha, GLenum dalpha);
void orivon_gl_track_BlendEquation (GLenum mode);
void orivon_gl_track_BlendEquationSeparate (GLenum rgb, GLenum alpha);
void orivon_gl_track_CullFace (GLenum mode);
void orivon_gl_track_FrontFace (GLenum mode);
void orivon_gl_track_DepthFunc (GLenum func);
void orivon_gl_track_DepthMask (GLboolean flag);
void orivon_gl_track_DepthRangef (GLfloat n, GLfloat f);
void orivon_gl_track_LineWidth (GLfloat width);
void orivon_gl_track_PolygonOffset (GLfloat factor, GLfloat units);
void orivon_gl_track_StencilFunc (GLenum func, GLint ref, GLuint mask);
void orivon_gl_track_StencilFuncSeparate (GLenum face, GLenum func, GLint ref, GLuint mask);
void orivon_gl_track_StencilMask (GLuint mask);
void orivon_gl_track_StencilMaskSeparate (GLenum face, GLuint mask);
void orivon_gl_track_StencilOp (GLenum fail, GLenum zfail, GLenum zpass);
void orivon_gl_track_StencilOpSeparate (GLenum face, GLenum fail, GLenum zfail, GLenum zpass);
void orivon_gl_track_ActiveTexture (GLenum texture);
void orivon_gl_track_BindSampler (GLuint unit, GLuint sampler);
void orivon_gl_track_UseProgram (GLuint program);
void orivon_gl_track_DeleteProgram (GLuint program);
#endif
