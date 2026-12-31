// Questions OpenGL ES and EGL answer, asked in the odd ways: fences, queries, a shader deleted while attached, images
// of nothing, more contexts than a program is likely to make. Every line is "<id> <what was seen>"; Mesa's lines are
// the expectation.
#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <GLES3/gl3.h>
#include <stdint.h>
#include "../es/common.h"
#include "../es/check.h"

static void n(const char *id, long v) { printf("%s %ld e%x\n", id, v, err()); }

int main(void) {
	start(3);
	GLint v = -1;
	GLsizei len = -1;
	// Fences.
	GLsync s = glFenceSync(GL_SYNC_GPU_COMMANDS_COMPLETE, 0);
	n("sync.made", s != 0);
	glWaitSync(s, 0, GL_TIMEOUT_IGNORED); n("sync.wait-server", 0);
	GLenum r = glClientWaitSync(s, GL_SYNC_FLUSH_COMMANDS_BIT, 1000000000);
	n("sync.client-wait", r == GL_ALREADY_SIGNALED || r == GL_CONDITION_SATISFIED);
	n("sync.again", glClientWaitSync(s, 0, 0));
	glGetSynciv(s, GL_SYNC_STATUS, 1, &len, &v); n("sync.status", v);
	glGetSynciv(s, GL_OBJECT_TYPE, 1, &len, &v); n("sync.type", v);
	glGetSynciv(s, GL_SYNC_CONDITION, 1, &len, &v); n("sync.condition", v);
	glDeleteSync(s); n("sync.deleted", glIsSync(s));
	n("sync.wait-deleted", glClientWaitSync(s, 0, 0));
	v = -1; glGetSynciv(s, GL_SYNC_STATUS, 1, &len, &v); n("sync.status-deleted", v);
	// Queries.
	GLuint q[2], u = 77;
	glGenQueries(2, q);
	n("query.is-unused", glIsQuery(q[0]));
	glGetQueryObjectuiv(q[0], GL_QUERY_RESULT_AVAILABLE, &u); n("query.never-begun", u);
	glBeginQuery(GL_ANY_SAMPLES_PASSED, q[0]);
	u = 77; glGetQueryObjectuiv(q[0], GL_QUERY_RESULT, &u); n("query.while-active", u);
	glGetQueryiv(GL_ANY_SAMPLES_PASSED, GL_CURRENT_QUERY, &v); n("query.current", v == (GLint)q[0]);
	glEndQuery(GL_ANY_SAMPLES_PASSED);
	u = 77; glGetQueryObjectuiv(q[0], GL_QUERY_RESULT, &u); n("query.result", u);
	u = 77; glGetQueryObjectuiv(12345, GL_QUERY_RESULT, &u); n("query.no-such", u);
	// A shader deleted while a program holds it.
	GLuint vs = glCreateShader(GL_VERTEX_SHADER), p = glCreateProgram();
	glAttachShader(p, vs); glDeleteShader(vs);
	v = -1; glGetShaderiv(vs, GL_DELETE_STATUS, &v); n("shader.delete-status", v);
	glDetachShader(p, vs); n("shader.gone", glIsShader(vs));
	// Bindings and switches.
	glGetIntegerv(GL_FRAMEBUFFER_BINDING, &v); n("get.framebuffer", v);
	glGetIntegerv(GL_VERTEX_ARRAY_BINDING, &v); n("get.vertex-array", v);
	n("restart.off", glIsEnabled(GL_PRIMITIVE_RESTART_FIXED_INDEX));
	glEnable(GL_PRIMITIVE_RESTART_FIXED_INDEX); n("restart.on", glIsEnabled(GL_PRIMITIVE_RESTART_FIXED_INDEX));
	glGetIntegerv(GL_PRIMITIVE_RESTART_FIXED_INDEX, &v); n("restart.get", v);
	GLint samples[4] = {-1, -1, -1, -1};
	glGetInternalformativ(GL_RENDERBUFFER, GL_RGB, GL_NUM_SAMPLE_COUNTS, 1, samples); n("format.not-renderable", 0);
	{ GLint v = 0; glGetIntegerv(0x82FB /* GL_CONTEXT_RELEASE_BEHAVIOR */, &v); printf("release-behaviour %x %x\n", v, glGetError()); }
	// EGL: nothing to make an image of, and contexts in numbers.
	PFNEGLCREATEIMAGEKHRPROC make = (PFNEGLCREATEIMAGEKHRPROC)eglGetProcAddress("eglCreateImageKHR");
	PFNEGLDESTROYIMAGEKHRPROC unmake = (PFNEGLDESTROYIMAGEKHRPROC)eglGetProcAddress("eglDestroyImageKHR");
	EGLImageKHR image = make(dpy, ctx, EGL_GL_TEXTURE_2D_KHR, (EGLClientBuffer)(uintptr_t)999, NULL);
	{ EGLint e = eglGetError(); printf("image.no-texture %d %x\n", image == EGL_NO_IMAGE_KHR, e); }
	{ EGLBoolean ok = unmake(dpy, (EGLImageKHR)(uintptr_t)999999); EGLint e = eglGetError(); printf("image.destroy-unknown %d %x\n", ok, e); }
	{ EGLBoolean ok = unmake(dpy, EGL_NO_IMAGE_KHR); EGLint e = eglGetError(); printf("image.destroy-none %d %x\n", ok, e); }
	const EGLint ca[] = {EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE};
	EGLContext many[40];
	int made = 0;
	for (int i = 0; i < 40; i++) { many[i] = eglCreateContext(dpy, cfg, ctx, ca); made += many[i] != EGL_NO_CONTEXT; }
	printf("contexts.shared %d %x\n", made, eglGetError());
	for (int i = 0; i < 40; i++) eglDestroyContext(dpy, many[i]);
	printf("contexts.destroyed %x\n", eglGetError());
	n("after", 1);
	printf("end\n");
	return 0;
}
