/* eglChooseConfig matches each attribute as EGL 1.5 table 3.4 says: at least, exactly or as a mask. */
#include "common.h"
#include "check.h"

static int matching(EGLint name, EGLint want) {
    const EGLint list[] = {name, want, EGL_NONE};
    EGLint n = -1;
    return eglChooseConfig(dpy, list, NULL, 0, &n) ? n : -1;
}

int main(void) {
    start(3);
    EGLint all = 0;
    eglGetConfigs(dpy, NULL, 0, &all);
    CHECK("choose.luminance", matching(EGL_LUMINANCE_SIZE, 1) == 0, "%d configs", matching(EGL_LUMINANCE_SIZE, 1));
    CHECK("choose.alpha-mask", matching(EGL_ALPHA_MASK_SIZE, 1) == 0, "%d configs", matching(EGL_ALPHA_MASK_SIZE, 1));
    CHECK("choose.level", matching(EGL_LEVEL, 3) == 0, "%d configs", matching(EGL_LEVEL, 3));
    CHECK("choose.bind-rgb", matching(EGL_BIND_TO_TEXTURE_RGB, EGL_TRUE) >= 0, "failed");
    CHECK("choose.swap-interval", matching(EGL_MAX_SWAP_INTERVAL, 1000) == 0, "%d configs", matching(EGL_MAX_SWAP_INTERVAL, 1000));
    CHECK("choose.transparent-type", matching(EGL_TRANSPARENT_TYPE, EGL_TRANSPARENT_RGB) == 0, "%d configs", matching(EGL_TRANSPARENT_TYPE, EGL_TRANSPARENT_RGB));
    CHECK("choose.pbuffer-ignored", matching(EGL_MAX_PBUFFER_WIDTH, 1 << 20) == matching(EGL_RED_SIZE, 0), "%d configs", matching(EGL_MAX_PBUFFER_WIDTH, 1 << 20));
    printf("end\n");
    return 0;
}
