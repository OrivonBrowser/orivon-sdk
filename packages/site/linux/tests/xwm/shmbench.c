/* What MIT-SHM costs against plain PutImage: frames of a few sizes put into a window, each followed by a round trip, and
 * the time a frame. Built as a program of the C library and run through xsession, and natively for comparison. */
#include <X11/Xlib.h>
#include <X11/Xutil.h>
#include <X11/extensions/XShm.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ipc.h>
#include <sys/shm.h>
#include <time.h>

#define FRAMES 60

static double now (void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec * 1e3 + t.tv_nsec / 1e6;
}

static int failed;
static int on_error (Display *display, XErrorEvent *event) { (void) display; (void) event; failed = 1; return 0; }

static void run (Display *display, Window window, GC gc, int width, int height)
{
    int screen = DefaultScreen(display), shared = XShmQueryExtension(display), i;
    Visual *visual = DefaultVisual(display, screen);
    XImage *plain = XCreateImage(display, visual, 24, ZPixmap, 0, malloc((size_t) width * height * 4), width, height, 32, 0);
    double start;

    start = now();
    for (i = 0; i < FRAMES; i++) {
        memset(plain->data, i * 4, (size_t) width * height * 4);
        XPutImage(display, window, gc, plain, 0, 0, 0, 0, width, height);
        XSync(display, False);
    }
    printf("%4dx%-4d PutImage     %6.2f ms a frame\n", width, height, (now() - start) / FRAMES);
    XDestroyImage(plain);
    if (!shared) { printf("          no MIT-SHM\n"); return; }

    XShmSegmentInfo segment;
    XImage *image = XShmCreateImage(display, visual, 24, ZPixmap, NULL, &segment, width, height);
    segment.shmid = shmget(IPC_PRIVATE, (size_t) image->bytes_per_line * height, IPC_CREAT | 0600);
    if (segment.shmid < 0) { perror("shmget"); XDestroyImage(image); return; }
    segment.shmaddr = image->data = shmat(segment.shmid, NULL, 0);
    segment.readOnly = True;
    failed = 0;
    XShmAttach(display, &segment);
    XSync(display, False);
    if (failed) printf("          MIT-SHM: the server cannot attach\n");
    else {
        start = now();
        for (i = 0; i < FRAMES; i++) {
            memset(image->data, i * 4, (size_t) width * height * 4);
            XShmPutImage(display, window, gc, image, 0, 0, 0, 0, width, height, False);
            XSync(display, False);
        }
        printf("%4dx%-4d XShmPutImage %6.2f ms a frame\n", width, height, (now() - start) / FRAMES);
        XShmDetach(display, &segment);
    }
    shmdt(segment.shmaddr);
    shmctl(segment.shmid, IPC_RMID, NULL);
    image->data = NULL;
    XDestroyImage(image);
}

int main (void)
{
    Display *display = XOpenDisplay(NULL);
    if (!display) { fprintf(stderr, "no display\n"); return 1; }
    XSetErrorHandler(on_error);
    Window window = XCreateSimpleWindow(display, DefaultRootWindow(display), 0, 0, 800, 600, 0, 0, 0);
    XStoreName(display, window, "shmbench");
    XSelectInput(display, window, ExposureMask);
    XMapWindow(display, window);
    XEvent event;
    XNextEvent(display, &event);
    GC gc = XCreateGC(display, window, 0, NULL);
    run(display, window, gc, 64, 64);
    run(display, window, gc, 320, 240);
    run(display, window, gc, 800, 600);
    XCloseDisplay(display);
    return 0;
}
