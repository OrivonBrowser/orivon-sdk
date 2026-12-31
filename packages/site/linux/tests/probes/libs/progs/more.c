// pkgs: wayland-client wayland-cursor wayland-egl egl glesv2 epoxy girepository-2.0 gmodule-2.0
/* libepoxy over EGL, libwayland-cursor's built-in theme, wl_egl_window and GIRepository reading a typelib the site brings. */
#include <wayland-client.h>
#include <wayland-cursor.h>
#include <wayland-egl.h>
#include <epoxy/gl.h>
#include <epoxy/egl.h>
#include <girepository/girepository.h>
#include <gmodule.h>
#include "p.h"
static struct wl_compositor *comp;
static struct wl_shm *shm;
static void global (void *d, struct wl_registry *r, uint32_t n, const char *i, uint32_t v) {
	if (!strcmp (i, "wl_compositor")) comp = wl_registry_bind (r, n, &wl_compositor_interface, 4);
	if (!strcmp (i, "wl_shm")) shm = wl_registry_bind (r, n, &wl_shm_interface, 1);
}
static void gone (void *d, struct wl_registry *r, uint32_t n) {}
static const struct wl_registry_listener listener = { global, gone };
static void cursors (void) {
	static const char *names[] = { "left_ptr", "default", "watch", "xterm", "hand1", "grabbing", "no-such-cursor" };
	for (int size = 24; size <= 48; size += 24) {
		struct wl_cursor_theme *t = wl_cursor_theme_load ("probe-no-theme", size, shm);
		if (size == 24) P ("cursor.theme", "%d", t != NULL);
		for (int i = 0; t && i < 7; i++) {
			char id[64]; snprintf (id, sizeof id, "cursor.%d.%s", size, names[i]);
			struct wl_cursor *c = wl_cursor_theme_get_cursor (t, names[i]);
			if (!c) { P (id, "none"); continue; }
			struct wl_cursor_image *im = c->images[0];
			P (id, "n=%u %ux%u hot=%u,%u buffer=%d frame=%d", c->image_count, im->width, im->height, im->hotspot_x, im->hotspot_y, wl_cursor_image_get_buffer (im) != NULL, wl_cursor_frame (c, 0));
		}
		if (t) wl_cursor_theme_destroy (t);
	}
}
static void gl (struct wl_display *display) {
	EGLDisplay d = eglGetDisplay ((EGLNativeDisplayType) display); EGLint major = 0, minor = 0, n = 0; EGLConfig cfg;
	P ("egl.initialize", "%d", eglInitialize (d, &major, &minor) && major == 1);
	P ("epoxy.egl.version", "%d", epoxy_egl_version (d) >= 14);
	P ("epoxy.egl.extension", "%d", epoxy_has_egl_extension (d, "EGL_no_such_extension"));
	const EGLint want[] = { EGL_SURFACE_TYPE, EGL_WINDOW_BIT, EGL_RED_SIZE, 8, EGL_ALPHA_SIZE, 8, EGL_RENDERABLE_TYPE, EGL_OPENGL_ES2_BIT, EGL_NONE };
	eglBindAPI (EGL_OPENGL_ES_API);
	P ("egl.config", "%d", eglChooseConfig (d, want, &cfg, 1, &n) && n == 1);
	const EGLint two[] = { EGL_CONTEXT_CLIENT_VERSION, 2, EGL_NONE };
	EGLContext c = eglCreateContext (d, cfg, EGL_NO_CONTEXT, two);
	struct wl_surface *s = wl_compositor_create_surface (comp);
	struct wl_egl_window *w = wl_egl_window_create (s, 32, 16);
	int ww = 0, wh = 0; wl_egl_window_get_attached_size (w, &ww, &wh); P ("wlegl.attached.before", "%dx%d", ww, wh);
	EGLSurface surf = eglCreateWindowSurface (d, cfg, (EGLNativeWindowType) w, NULL);
	P ("egl.current", "%d", eglMakeCurrent (d, surf, surf, c));
	/* No frame callback comes for a window with no role: a swap must not wait for one. */
	eglSwapInterval (d, 0);
	P ("epoxy.gl.version", "%d", epoxy_gl_version () >= 20);
	P ("epoxy.gl.desktop", "%d", epoxy_is_desktop_gl ());
	P ("epoxy.gl.extension.none", "%d", epoxy_has_gl_extension ("GL_no_such_extension"));
	glClearColor (1, 0, 1, 1); glClear (GL_COLOR_BUFFER_BIT); unsigned char px[4] = { 0 };
	glReadPixels (0, 0, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, px); P ("epoxy.gl.pixel", "%d,%d,%d,%d", px[0], px[1], px[2], px[3]);
	P ("epoxy.gl.error", "%#x", glGetError ());
	P ("egl.swap", "%d", eglSwapBuffers (d, surf));
	wl_egl_window_get_attached_size (w, &ww, &wh); P ("wlegl.attached.after", "%dx%d", ww, wh);
	wl_egl_window_resize (w, 48, 24, 0, 0); glClear (GL_COLOR_BUFFER_BIT); eglSwapBuffers (d, surf);
	EGLint qw = 0, qh = 0; eglQuerySurface (d, surf, EGL_WIDTH, &qw); eglQuerySurface (d, surf, EGL_HEIGHT, &qh);
	P ("wlegl.resize", "%dx%d", qw, qh);
	eglMakeCurrent (d, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
	eglDestroySurface (d, surf); wl_egl_window_destroy (w); eglDestroyContext (d, c); wl_surface_destroy (s);
	P ("egl.terminate", "%d", eglTerminate (d));
}
static void gir (const char *dir) {
	GError *e = NULL; GIRepository *r = gi_repository_new ();
	gi_repository_prepend_search_path (r, dir);
	int found = gi_repository_require (r, "NoSuch", "1.0", 0, &e) != NULL;
	P ("gir.require.absent", "%d %d", found, e ? e->code : -1); g_clear_error (&e);
	P ("gir.require", "%d", gi_repository_require (r, "GLib", "2.0", 0, &e) != NULL);
	if (e) { fprintf (stderr, "%s\n", e->message); g_clear_error (&e); return; }
	P ("gir.loaded", "%d", gi_repository_is_registered (r, "GLib", "2.0"));
	P ("gir.version", "%s", gi_repository_get_version (r, "GLib"));
	P ("gir.n_infos", "%d", gi_repository_get_n_infos (r, "GLib") > 500);
	GIBaseInfo *f = gi_repository_find_by_name (r, "GLib", "ascii_strup");
	P ("gir.find", "%d %s", f && GI_IS_FUNCTION_INFO (f), f ? gi_base_info_get_name (f) : "-");
	if (!f) return;
	P ("gir.args", "%u", gi_callable_info_get_n_args (GI_CALLABLE_INFO (f)));
	GIArgument in[2] = { { .v_string = (char *) "probe" }, { .v_ssize = -1 } }, ret = { 0 };
	gboolean ok = gi_function_info_invoke (GI_FUNCTION_INFO (f), in, 2, NULL, 0, &ret, &e);
	P ("gir.invoke", "%d %s", ok, ok ? ret.v_string : "-");
	if (e) { fprintf (stderr, "invoke: %s\n", e->message); g_clear_error (&e); }
	P ("gir.invoke.said", "%d", 1);
}
int main (void) {
	P ("gmodule.supported", "%d", g_module_supported ());
	GModule *self = g_module_open (NULL, 0); gpointer sym = NULL;
	P ("gmodule.self", "%d", self != NULL);
	P ("gmodule.symbol", "%d", self && g_module_symbol (self, "main", &sym));
	GModule *none = g_module_open ("/probe/no-such.so", 0); P ("gmodule.absent", "%d %d", none != NULL, g_module_error () != NULL);
	struct wl_display *display = wl_display_connect (NULL);
	P ("wayland.connect", "%d", display != NULL);
	if (display) {
		struct wl_registry *reg = wl_display_get_registry (display); wl_registry_add_listener (reg, &listener, NULL); wl_display_roundtrip (display);
		cursors (); gl (display); wl_display_disconnect (display);
	}
	const char *dir = getenv ("PROBE_TYPELIBS"); gir (dir ? dir : "/probe/typelib");
	P ("end.more", "ok");
	return 0;
}
