// pkgs: cairo cairo-svg cairo-pdf cairo-ps cairo-script cairo-script-interpreter
/* Cairo: every operator, gradients, a mesh, and the image, SVG, PDF, PostScript, script and recording surfaces. */
#include <cairo.h>
#include <cairo-svg.h>
#include <cairo-pdf.h>
#include <cairo-ps.h>
#include <cairo-script.h>
#include <cairo-script-interpreter.h>
#include <sys/stat.h>
#include "p.h"
static unsigned sum (cairo_surface_t *s) {
	cairo_surface_flush (s); unsigned char *d = cairo_image_surface_get_data (s); unsigned h = 2166136261u; int n = cairo_image_surface_get_stride (s) * cairo_image_surface_get_height (s);
	for (int i = 0; i < n; i++) h = (h ^ d[i]) * 16777619u; return h;
}
static void draw (cairo_t *cr) {
	cairo_set_source_rgb (cr, 1, 0, 0); cairo_rectangle (cr, 4, 4, 30, 30); cairo_fill (cr);
	cairo_set_source_rgba (cr, 0, 0, 1, 0.5); cairo_arc (cr, 32, 32, 20, 0, 6.2831853); cairo_fill (cr);
	cairo_set_line_width (cr, 3); double dash[] = { 5, 2 }; cairo_set_dash (cr, dash, 2, 0); cairo_set_source_rgb (cr, 0, 0, 0); cairo_move_to (cr, 2, 60); cairo_curve_to (cr, 20, 0, 40, 60, 62, 2); cairo_stroke (cr);
}
static void image (const char *id, void (*f) (cairo_t *)) {
	cairo_surface_t *s = cairo_image_surface_create (CAIRO_FORMAT_ARGB32, 64, 64); cairo_t *cr = cairo_create (s); f (cr);
	P (id, "%d %08x", cairo_status (cr), sum (s)); cairo_destroy (cr); cairo_surface_destroy (s);
}
static void linear (cairo_t *cr) { cairo_pattern_t *p = cairo_pattern_create_linear (0, 0, 64, 64); cairo_pattern_add_color_stop_rgb (p, 0, 1, 0, 0); cairo_pattern_add_color_stop_rgba (p, 1, 0, 1, 0, 0.3); cairo_set_source (cr, p); cairo_paint (cr); }
static void radial (cairo_t *cr) { cairo_pattern_t *p = cairo_pattern_create_radial (20, 20, 2, 32, 32, 40); cairo_pattern_add_color_stop_rgb (p, 0, 1, 1, 1); cairo_pattern_add_color_stop_rgb (p, 1, 0, 0, 0.5); cairo_pattern_set_extend (p, CAIRO_EXTEND_REFLECT); cairo_set_source (cr, p); cairo_paint (cr); }
static void mesh (cairo_t *cr) {
	cairo_pattern_t *p = cairo_pattern_create_mesh (); cairo_mesh_pattern_begin_patch (p); cairo_mesh_pattern_move_to (p, 0, 0); cairo_mesh_pattern_line_to (p, 64, 0); cairo_mesh_pattern_line_to (p, 60, 64); cairo_mesh_pattern_line_to (p, 0, 50);
	cairo_mesh_pattern_set_corner_color_rgb (p, 0, 1, 0, 0); cairo_mesh_pattern_set_corner_color_rgb (p, 1, 0, 1, 0); cairo_mesh_pattern_set_corner_color_rgb (p, 2, 0, 0, 1); cairo_mesh_pattern_set_corner_color_rgb (p, 3, 1, 1, 0); cairo_mesh_pattern_end_patch (p); cairo_set_source (cr, p); cairo_paint (cr);
}
static cairo_operator_t current;
static void op (cairo_t *cr) { cairo_set_source_rgba (cr, 1, 0.5, 0, 0.7); cairo_rectangle (cr, 0, 0, 40, 40); cairo_fill (cr); cairo_set_operator (cr, current); cairo_set_source_rgba (cr, 0, 0.3, 1, 0.6); cairo_rectangle (cr, 20, 20, 44, 44); cairo_fill (cr); }
static long size_of (const char *f) { struct stat st; return stat (f, &st) ? -1 : (long) st.st_size; }
static void head (const char *f, char *out) { FILE *x = fopen (f, "rb"); out[0] = 0; if (x) { size_t n = fread (out, 1, 5, x); out[n] = 0; fclose (x); } }
static cairo_surface_t *script_target (void *c, cairo_content_t content, double w, double h, long uid) { return cairo_image_surface_create (CAIRO_FORMAT_ARGB32, 64, 64); }
int main (void) {
	P ("cairo.version", "%s", cairo_version_string ());
	image ("cairo.image.shapes", draw); image ("cairo.gradient.linear", linear); image ("cairo.gradient.radial", radial); image ("cairo.gradient.mesh", mesh);
	for (current = CAIRO_OPERATOR_CLEAR; current <= CAIRO_OPERATOR_HSL_LUMINOSITY; current++) { char id[32]; snprintf (id, sizeof id, "cairo.operator.%d", current); image (id, op); }
	char h[8];
	cairo_surface_t *s; cairo_t *cr;
	const char *names[] = { "cairo.svg", "cairo.pdf", "cairo.ps" }, *files[] = { "/tmp/o.svg", "/tmp/o.pdf", "/tmp/o.ps" };
	for (int i = 0; i < 3; i++) {
		s = i == 0 ? cairo_svg_surface_create (files[i], 64, 64) : i == 1 ? cairo_pdf_surface_create (files[i], 64, 64) : cairo_ps_surface_create (files[i], 64, 64);
		cr = cairo_create (s); draw (cr); cairo_show_page (cr); int st = cairo_status (cr); cairo_destroy (cr); cairo_surface_destroy (s); head (files[i], h);
		P (names[i], "%d %s %d", st, h, size_of (files[i]) > 200);
	}
	cairo_device_t *dev = cairo_script_create ("/tmp/o.cs"); s = cairo_script_surface_create (dev, CAIRO_CONTENT_COLOR_ALPHA, 64, 64); cr = cairo_create (s); draw (cr); cairo_destroy (cr); cairo_surface_destroy (s); cairo_device_destroy (dev);
	P ("cairo.script.write", "%d", size_of ("/tmp/o.cs") > 100);
	cairo_script_interpreter_t *in = cairo_script_interpreter_create (); cairo_script_interpreter_hooks_t hooks = { .surface_create = script_target }; cairo_script_interpreter_install_hooks (in, &hooks);
	P ("cairo.script.run", "%d", cairo_script_interpreter_run (in, "/tmp/o.cs"));
	s = cairo_recording_surface_create (CAIRO_CONTENT_COLOR_ALPHA, NULL); cr = cairo_create (s); draw (cr); double x, y, w, hh; cairo_recording_surface_ink_extents (s, &x, &y, &w, &hh); P ("cairo.recording.extents", "%.0f %.0f %.0f %.0f", x, y, w, hh);
	cairo_destroy (cr); cairo_surface_t *t = cairo_image_surface_create (CAIRO_FORMAT_ARGB32, 64, 64); cr = cairo_create (t); cairo_set_source_surface (cr, s, 0, 0); cairo_paint (cr); P ("cairo.recording.replay", "%08x", sum (t));
	int wrote = cairo_surface_write_to_png (t, "/tmp/o.png"); P ("cairo.png.roundtrip", "%d %d", wrote, cairo_image_surface_get_width (cairo_image_surface_create_from_png ("/tmp/o.png")));
	cairo_matrix_t m; cairo_matrix_init_rotate (&m, 0.5); P ("cairo.matrix", "%.4f %d", m.xx, cairo_matrix_invert (&m));
	cairo_surface_t *bad = cairo_image_surface_create (CAIRO_FORMAT_ARGB32, 100000, 100000); P ("cairo.image.toobig", "%d", cairo_surface_status (bad));
	P ("end.cairo", "ok"); return 0;
}
