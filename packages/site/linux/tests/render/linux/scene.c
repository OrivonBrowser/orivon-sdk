// The same picture shown under every wl_output transform and under a viewport, for Linux to draw: a compositor's screenshot of
// this is what the renderer must show for the same scene. Positions and patterns are those of tests/render/linux.ts.
#define _GNU_SOURCE
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>
#include <wayland-client.h>
#include "viewporter.h"
#include "xdg-shell.h"

static struct wl_compositor *compositor;
static struct wl_subcompositor *subcompositor;
static struct wl_shm *shm;
static struct xdg_wm_base *base;
static struct wp_viewporter *viewporter;
static int width, height, drawn, dense = 1; // buffer pixels for one window unit: the output's scale, so nothing is stretched

static void global(void *data, struct wl_registry *registry, uint32_t name, const char *interface, uint32_t version) {
    (void)data; (void)version;
    if (!strcmp(interface, "wl_compositor")) compositor = wl_registry_bind(registry, name, &wl_compositor_interface, 4);
    else if (!strcmp(interface, "wl_subcompositor")) subcompositor = wl_registry_bind(registry, name, &wl_subcompositor_interface, 1);
    else if (!strcmp(interface, "wl_shm")) shm = wl_registry_bind(registry, name, &wl_shm_interface, 1);
    else if (!strcmp(interface, "xdg_wm_base")) base = wl_registry_bind(registry, name, &xdg_wm_base_interface, 1);
    else if (!strcmp(interface, "wp_viewporter")) viewporter = wl_registry_bind(registry, name, &wp_viewporter_interface, 1);
}
static void gone(void *data, struct wl_registry *registry, uint32_t name) { (void)data; (void)registry; (void)name; }
static const struct wl_registry_listener globals = { global, gone };

static void ping(void *data, struct xdg_wm_base *shell, uint32_t serial) { (void)data; xdg_wm_base_pong(shell, serial); }
static const struct xdg_wm_base_listener shells = { ping };

static struct wl_buffer *buffer(int w, int h, int seed) {
    int size = w * h * 4, fd = memfd_create("pixels", 0);
    if (fd < 0 || ftruncate(fd, size)) exit(1);
    uint32_t *data = mmap(NULL, size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
    if (data == MAP_FAILED) exit(1);
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
        uint32_t n = (uint32_t)(seed * 7919 + (x >> 1) * 31 + (y >> 1) * 977 + (x & 1) * 13 + (y & 1) * 5) * 2654435761u;
        data[y * w + x] = 0xff000000u | ((n & 255) << 16) | (n & 0xff00) | ((n >> 16) & 255);
    }
    struct wl_shm_pool *pool = wl_shm_create_pool(shm, fd, size);
    struct wl_buffer *result = wl_shm_pool_create_buffer(pool, 0, w, h, w * 4, WL_SHM_FORMAT_XRGB8888);
    wl_shm_pool_destroy(pool);
    close(fd);
    return result;
}

static struct wl_surface *child(struct wl_surface *parent, int x, int y, int w, int h, int seed, int transform, int scale) {
    struct wl_surface *surface = wl_compositor_create_surface(compositor);
    struct wl_subsurface *sub = wl_subcompositor_get_subsurface(subcompositor, surface, parent);
    wl_subsurface_set_position(sub, x, y);
    wl_surface_set_buffer_transform(surface, transform);
    wl_surface_set_buffer_scale(surface, scale);
    wl_surface_attach(surface, buffer(w, h, seed), 0, 0);
    wl_surface_damage_buffer(surface, 0, 0, w, h);
    return surface;
}

static void frame_done(void *data, struct wl_callback *callback, uint32_t time) { (void)data; (void)time; wl_callback_destroy(callback); drawn = 1; }
static const struct wl_callback_listener frames = { frame_done };

static void configured(void *data, struct xdg_surface *xdg, uint32_t serial) {
    struct wl_surface *root = data;
    static int shown;
    xdg_surface_ack_configure(xdg, serial);
    if (shown++) { wl_surface_commit(root); return; }
    if (width <= 0 || height <= 0) exit(2);
    for (int t = 0; t < 8; t++) wl_surface_commit(child(root, 10 + (t % 4) * 60, 10 + (t / 4) * 60, 36 * dense, 22 * dense, 3, t, dense));
    wl_surface_commit(child(root, 10, 130, 48, 32, 5, WL_OUTPUT_TRANSFORM_90, 2));
    struct wl_surface *cut = child(root, 80, 130, 48 * dense, 32 * dense, 7, WL_OUTPUT_TRANSFORM_NORMAL, dense);
    struct wp_viewport *viewport = wp_viewporter_get_viewport(viewporter, cut);
    wp_viewport_set_source(viewport, wl_fixed_from_int(5), wl_fixed_from_int(4), wl_fixed_from_int(30), wl_fixed_from_int(20));
    wp_viewport_set_destination(viewport, 30, 20);
    wl_surface_commit(cut);
    wl_surface_set_buffer_scale(root, dense);
    wl_surface_attach(root, buffer(width * dense, height * dense, 1), 0, 0);
    wl_surface_damage_buffer(root, 0, 0, width * dense, height * dense);
    wl_callback_add_listener(wl_surface_frame(root), &frames, NULL);
    wl_surface_commit(root);
}
static const struct xdg_surface_listener surfaces = { configured };

static void sized(void *data, struct xdg_toplevel *top, int32_t w, int32_t h, struct wl_array *states) { (void)data; (void)top; (void)states; width = w; height = h; }
static void closed(void *data, struct xdg_toplevel *top) { (void)data; (void)top; exit(0); }
static const struct xdg_toplevel_listener tops = { .configure = sized, .close = closed };

int main(int argc, char **argv) {
    if (argc > 1) dense = atoi(argv[1]);
    struct wl_display *display = wl_display_connect(NULL);
    if (!display) return 1;
    wl_registry_add_listener(wl_display_get_registry(display), &globals, NULL);
    wl_display_roundtrip(display);
    if (!compositor || !subcompositor || !shm || !base || !viewporter) return 1;
    xdg_wm_base_add_listener(base, &shells, NULL);
    struct wl_surface *root = wl_compositor_create_surface(compositor);
    struct xdg_surface *xdg = xdg_wm_base_get_xdg_surface(base, root);
    xdg_surface_add_listener(xdg, &surfaces, root);
    xdg_toplevel_add_listener(xdg_surface_get_toplevel(xdg), &tops, NULL);
    wl_surface_commit(root);
    while (wl_display_dispatch(display) >= 0) if (drawn) { puts("drawn"); fflush(stdout); drawn = 0; }
    return 0;
}
