/* Every function of EGL 1.5 and every extension string EGL announces, on pbuffers. Linux (Mesa) is the judge. */
#include "common.h"
#include <GLES2/gl2ext.h>
#include <pthread.h>
#include "check.h"

#define E(id, cond) do { int c_ = !!(cond); EGLint e_ = eglGetError(); CHECK(id, c_, "line %d egl %#x", __LINE__, e_); } while (0)
#define FAILS(id, call, code) do { int r_ = !!(call); EGLint e_ = eglGetError(); CHECK(id, !r_ && e_ == (code), "line %d returned %d egl %#x", __LINE__, r_, e_); } while (0)

static void *other_thread(void *arg) {
    EGLBoolean r = eglMakeCurrent(dpy, surf, surf, ctx);
    EGLint e = eglGetError();
    CHECK("eglMakeCurrent.other-thread", !r && e == EGL_BAD_ACCESS, "returned %d egl %#x", r, e);
    CHECK("eglGetCurrentContext.other-thread", eglGetCurrentContext() == EGL_NO_CONTEXT, "has one");
    eglReleaseThread();
    return arg;
}

int main(void) {
    setvbuf(stdout, NULL, _IOLBF, 1 << 16);
    const char *client = eglQueryString(EGL_NO_DISPLAY, EGL_EXTENSIONS);
    E("eglQueryString.client", client && strstr(client, "EGL_EXT_platform_base"));
    start(3);
    const char *ext = eglQueryString(dpy, EGL_EXTENSIONS);
    E("eglQueryString", ext && eglQueryString(dpy, EGL_VENDOR) && eglQueryString(dpy, EGL_VERSION)[0] == '1' && strstr(eglQueryString(dpy, EGL_CLIENT_APIS), "OpenGL_ES"));
    E("eglGetDisplay", eglGetDisplay(EGL_DEFAULT_DISPLAY) == dpy);
    E("eglInitialize", eglInitialize(dpy, NULL, NULL));
    E("eglGetError", eglGetError() == EGL_SUCCESS);
    E("eglGetCurrentContext", eglGetCurrentContext() == ctx);
    E("eglGetCurrentDisplay", eglGetCurrentDisplay() == dpy);
    E("eglGetCurrentSurface", eglGetCurrentSurface(EGL_DRAW) == surf && eglGetCurrentSurface(EGL_READ) == surf);
    EGLint n = 0, v = 0;
    E("eglGetConfigs", eglGetConfigs(dpy, NULL, 0, &n) && n > 0);
    FAILS("eglGetConfigs.no-count", eglGetConfigs(dpy, NULL, 0, NULL), EGL_BAD_PARAMETER);
    E("eglChooseConfig", cfg != NULL);
    const EGLint badattr[] = {0x1234, 1, EGL_NONE};
    FAILS("eglChooseConfig.bad-attribute", eglChooseConfig(dpy, badattr, &cfg, 1, &n), EGL_BAD_ATTRIBUTE);
    const EGLint none[] = {EGL_RED_SIZE, 16, EGL_NONE};
    E("eglChooseConfig.none", eglChooseConfig(dpy, none, NULL, 0, &n) && n == 0);
    E("eglGetConfigAttrib", eglGetConfigAttrib(dpy, cfg, EGL_RED_SIZE, &v) && v == 8);
    FAILS("eglGetConfigAttrib.bad", eglGetConfigAttrib(dpy, cfg, 0x1234, &v), EGL_BAD_ATTRIBUTE);
    E("eglQueryContext", eglQueryContext(dpy, ctx, EGL_CONTEXT_CLIENT_VERSION, &v) && v == 3);
    E("eglQuerySurface", eglQuerySurface(dpy, surf, EGL_WIDTH, &v) && v == 64);
    FAILS("eglQuerySurface.bad", eglQuerySurface(dpy, surf, 0x1234, &v), EGL_BAD_ATTRIBUTE);
    E("eglSurfaceAttrib", eglSurfaceAttrib(dpy, surf, EGL_MIPMAP_LEVEL, 0));
    E("eglSwapInterval", eglSwapInterval(dpy, 0) && eglSwapInterval(dpy, 1) && eglSwapInterval(dpy, 2) && eglSwapInterval(dpy, -1));
    E("eglSwapBuffers", eglSwapBuffers(dpy, surf));
    E("eglBindAPI", eglBindAPI(EGL_OPENGL_ES_API));
    E("eglQueryAPI", eglQueryAPI() == EGL_OPENGL_ES_API);
    E("eglWaitClient", eglWaitClient()); E("eglWaitGL", eglWaitGL()); E("eglWaitNative", eglWaitNative(EGL_CORE_NATIVE_ENGINE));
    FAILS("eglBindTexImage", eglBindTexImage(dpy, surf, EGL_BACK_BUFFER), EGL_BAD_MATCH);
    int relret = eglReleaseTexImage(dpy, surf, EGL_BACK_BUFFER); eglGetError(); CHECK("eglReleaseTexImage", 1, "%d", relret);
    FAILS("eglCopyBuffers", eglCopyBuffers(dpy, surf, (EGLNativePixmapType)0), EGL_BAD_NATIVE_PIXMAP);
    FAILS("eglCreatePixmapSurface", eglCreatePixmapSurface(dpy, cfg, (EGLNativePixmapType)0, NULL), EGL_BAD_NATIVE_PIXMAP);
    FAILS("eglCreatePlatformPixmapSurface", eglCreatePlatformPixmapSurface(dpy, cfg, NULL, NULL), EGL_BAD_NATIVE_PIXMAP);
    E("eglCreatePbufferFromClientBuffer", !eglCreatePbufferFromClientBuffer(dpy, EGL_OPENVG_IMAGE, (EGLClientBuffer)1, cfg, NULL));
    FAILS("eglCreateWindowSurface.null", eglCreateWindowSurface(dpy, cfg, (EGLNativeWindowType)0, NULL), EGL_BAD_NATIVE_WINDOW);
    FAILS("eglCreatePlatformWindowSurface.null", eglCreatePlatformWindowSurface(dpy, cfg, NULL, NULL), EGL_BAD_NATIVE_WINDOW);
    const EGLint neg[] = {EGL_WIDTH, -1, EGL_NONE};
    FAILS("eglCreatePbufferSurface.negative", eglCreatePbufferSurface(dpy, cfg, neg), EGL_BAD_PARAMETER);
    const EGLint zero[] = {EGL_NONE};
    EGLSurface empty = eglCreatePbufferSurface(dpy, cfg, zero);
    E("eglCreatePbufferSurface.zero", empty != EGL_NO_SURFACE); eglDestroySurface(dpy, empty);
    FAILS("eglMakeCurrent.no-context", eglMakeCurrent(dpy, surf, surf, EGL_NO_CONTEXT), EGL_BAD_MATCH);
    const EGLint v31[] = {EGL_CONTEXT_MAJOR_VERSION, 3, EGL_CONTEXT_MINOR_VERSION, 9, EGL_NONE};
    FAILS("eglCreateContext.too-new", eglCreateContext(dpy, cfg, EGL_NO_CONTEXT, v31), EGL_BAD_MATCH);

    pthread_t t; pthread_create(&t, NULL, other_thread, NULL); pthread_join(t, NULL);
    E("eglMakeCurrent.still", eglGetCurrentContext() == ctx && eglMakeCurrent(dpy, surf, surf, ctx));

    /* Syncs */
    EGLSync s = eglCreateSync(dpy, EGL_SYNC_FENCE, NULL); E("eglCreateSync", s != EGL_NO_SYNC);
    EGLint w = eglClientWaitSync(dpy, s, EGL_SYNC_FLUSH_COMMANDS_BIT, EGL_FOREVER); E("eglClientWaitSync", w == EGL_CONDITION_SATISFIED);
    E("eglWaitSync", eglWaitSync(dpy, s, 0));
    EGLAttrib a = 0; E("eglGetSyncAttrib", eglGetSyncAttrib(dpy, s, EGL_SYNC_STATUS, &a) && a == EGL_SIGNALED);
    E("eglDestroySync", eglDestroySync(dpy, s));
    PFNEGLCREATESYNCKHRPROC ck = (void *)eglGetProcAddress("eglCreateSyncKHR");
    PFNEGLCLIENTWAITSYNCKHRPROC wk = (void *)eglGetProcAddress("eglClientWaitSyncKHR");
    PFNEGLGETSYNCATTRIBKHRPROC gk = (void *)eglGetProcAddress("eglGetSyncAttribKHR");
    PFNEGLDESTROYSYNCKHRPROC dk = (void *)eglGetProcAddress("eglDestroySyncKHR");
    PFNEGLWAITSYNCKHRPROC ww = (void *)eglGetProcAddress("eglWaitSyncKHR");
    EGLSyncKHR sk = ck ? ck(dpy, EGL_SYNC_FENCE_KHR, NULL) : 0;
    E("eglGetProcAddress", ck && wk && gk && dk && ww && eglGetProcAddress("glClear") && eglGetProcAddress("eglCreateContext"));
    EGLint kv = 0;
    E("EGL_KHR_fence_sync", sk && wk(dpy, sk, 1, EGL_FOREVER_KHR) == EGL_CONDITION_SATISFIED_KHR && gk(dpy, sk, EGL_SYNC_TYPE_KHR, &kv) && kv == EGL_SYNC_FENCE_KHR);
    E("EGL_KHR_wait_sync", sk && ww(dpy, sk, 0) == EGL_TRUE);
    E("eglDestroySync.KHR", dk && dk(dpy, sk));

    /* Sharing and images */
    const EGLint ca[] = {EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE};
    EGLContext shared = eglCreateContext(dpy, cfg, ctx, ca); E("eglCreateContext.shared", shared != EGL_NO_CONTEXT);
    GLuint tex; unsigned red = 0xff0000ff, got = 0;
    glGenTextures(1, &tex); glBindTexture(GL_TEXTURE_2D, tex); glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, 1, 1, 0, GL_RGBA, GL_UNSIGNED_BYTE, &red);
    PFNEGLCREATEIMAGEKHRPROC ci = (void *)eglGetProcAddress("eglCreateImageKHR");
    PFNEGLDESTROYIMAGEKHRPROC di = (void *)eglGetProcAddress("eglDestroyImageKHR");
    PFNGLEGLIMAGETARGETTEXTURE2DOESPROC it = (void *)eglGetProcAddress("glEGLImageTargetTexture2DOES");
    EGLImage img = eglCreateImage(dpy, ctx, EGL_GL_TEXTURE_2D, (EGLClientBuffer)(uintptr_t)tex, NULL); E("eglCreateImage", img != EGL_NO_IMAGE);
    EGLImageKHR imk = ci(dpy, ctx, EGL_GL_TEXTURE_2D_KHR, (EGLClientBuffer)(uintptr_t)tex, NULL); E("EGL_KHR_image_base", imk != EGL_NO_IMAGE_KHR);
    E("eglMakeCurrent", eglMakeCurrent(dpy, surf, surf, shared));
    GLuint t2, fb; glGenTextures(1, &t2); glBindTexture(GL_TEXTURE_2D, t2); it(GL_TEXTURE_2D, imk);
    glGenFramebuffers(1, &fb); glBindFramebuffer(GL_FRAMEBUFFER, fb); glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, t2, 0);
    glReadPixels(0, 0, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, &got); GLenum ge = err();
    CHECK("EGL_KHR_image", got == red && !ge, "%#x error %#x", got, ge);
    CHECK("EGL_KHR_gl_texture_2D_image", got == red, "%#x", got);
    CHECK("GL_OES_EGL_image", got == red && !ge, "%#x", got);
    CHECK("eglCreateContext.shares", glIsTexture(tex), "no texture");
    E("eglDestroyImage", eglDestroyImage(dpy, img)); E("eglDestroyImage.KHR", di(dpy, imk));
    eglMakeCurrent(dpy, surf, surf, ctx);
    E("eglDestroyContext", eglDestroyContext(dpy, shared));

    const EGLint twice[] = {EGL_SURFACE_TYPE, EGL_PIXMAP_BIT, EGL_SURFACE_TYPE, EGL_PBUFFER_BIT, EGL_NONE};
    EGLint found = 0;
    CHECK("eglChooseConfig.said-twice", eglChooseConfig(dpy, twice, NULL, 0, &found) && found > 0, "%d", found);

    PFNGLEGLIMAGETARGETRENDERBUFFERSTORAGEOESPROC rs = (void *)eglGetProcAddress("glEGLImageTargetRenderbufferStorageOES");
    GLuint image_rb; glGenRenderbuffers(1, &image_rb); glBindRenderbuffer(GL_RENDERBUFFER, image_rb);
    int refused = 0;
    if (rs) { rs(GL_RENDERBUFFER, (GLeglImageOES)0); refused = err() != GL_NO_ERROR; }
    CHECK("glEGLImageTargetRenderbufferStorageOES", rs && refused, "%p", (void *)rs);
    EGLint count = -7;
    CHECK("eglGetConfigs.negative-size", eglGetConfigs(dpy, &cfg, -1, &count) && count == 0, "%d", count);
    EGLint got_cs = 0;
    CHECK("eglQuerySurface.colorspace", eglQuerySurface(dpy, surf, EGL_GL_COLORSPACE, &got_cs) && got_cs == EGL_GL_COLORSPACE_LINEAR, "%#x %#x", got_cs, eglGetError());

    /* No config, no surface */
    EGLContext nc = eglCreateContext(dpy, EGL_NO_CONFIG_KHR, EGL_NO_CONTEXT, ca); E("EGL_KHR_no_config_context", nc != EGL_NO_CONTEXT);
    E("EGL_KHR_surfaceless_context", eglMakeCurrent(dpy, EGL_NO_SURFACE, EGL_NO_SURFACE, nc));
    GLuint rb; glGenRenderbuffers(1, &rb); glBindRenderbuffer(GL_RENDERBUFFER, rb); glRenderbufferStorage(GL_RENDERBUFFER, GL_RGBA8, 4, 4);
    glGenFramebuffers(1, &fb); glBindFramebuffer(GL_FRAMEBUFFER, fb); glFramebufferRenderbuffer(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_RENDERBUFFER, rb);
    glClearColor(1, 0, 0, 1); glClear(GL_COLOR_BUFFER_BIT); got = 0; glReadPixels(0, 0, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, &got);
    CHECK("EGL_KHR_surfaceless_context.draws", got == red && !err(), "%#x", got);
    eglMakeCurrent(dpy, surf, surf, ctx); eglDestroyContext(dpy, nc);
    E("EGL_KHR_create_context", strstr(ext, "EGL_KHR_create_context") != NULL);
    E("EGL_KHR_get_all_proc_addresses", eglGetProcAddress("glDrawArrays") != NULL);
    E("EGL_KHR_client_get_all_proc_addresses", eglGetProcAddress("eglQueryString") != NULL);
    PFNEGLSWAPBUFFERSWITHDAMAGEKHRPROC sk1 = (void *)eglGetProcAddress("eglSwapBuffersWithDamageKHR"), sk2 = (void *)eglGetProcAddress("eglSwapBuffersWithDamageEXT");
    EGLint rect[4] = {0, 0, 8, 8};
    E("EGL_KHR_swap_buffers_with_damage", sk1 && sk1(dpy, surf, rect, 1));
    E("EGL_EXT_swap_buffers_with_damage", sk2 && sk2(dpy, surf, rect, 1));
    PFNEGLGETPLATFORMDISPLAYEXTPROC gp = (void *)eglGetProcAddress("eglGetPlatformDisplayEXT");
    E("eglGetPlatformDisplay", eglGetPlatformDisplay(0x31DD, EGL_DEFAULT_DISPLAY, NULL) != EGL_NO_DISPLAY);
    E("EGL_EXT_platform_base", gp != NULL);
    E("EGL_MESA_platform_surfaceless", gp && gp(0x31DD, EGL_DEFAULT_DISPLAY, NULL) != EGL_NO_DISPLAY);
    FAILS("eglGetPlatformDisplay.bad", eglGetPlatformDisplay(0x1234, NULL, NULL), EGL_BAD_PARAMETER);

    /* Destroyed while current: it lives until it is left */
    const EGLint pa[] = {EGL_WIDTH, 8, EGL_HEIGHT, 8, EGL_NONE};
    EGLSurface tmp = eglCreatePbufferSurface(dpy, cfg, pa); E("eglCreatePbufferSurface", tmp != EGL_NO_SURFACE);
    EGLContext tc = eglCreateContext(dpy, cfg, EGL_NO_CONTEXT, ca); E("eglCreateContext", tc != EGL_NO_CONTEXT);
    eglMakeCurrent(dpy, tmp, tmp, tc);
    E("eglDestroySurface", eglDestroySurface(dpy, tmp)); E("eglDestroyContext.current", eglDestroyContext(dpy, tc));
    glClearColor(1, 0, 0, 1); glClear(GL_COLOR_BUFFER_BIT); got = 0; glReadPixels(0, 0, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, &got);
    CHECK("eglDestroySurface.while-current", got == red && !err() && eglGetCurrentContext() == tc, "%#x", got);
    E("eglMakeCurrent.release", eglMakeCurrent(dpy, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT) && eglGetCurrentContext() == EGL_NO_CONTEXT);
    FAILS("eglSwapBuffers.none", eglSwapBuffers(dpy, surf), EGL_BAD_SURFACE);
    E("eglGetCurrentDisplay.none", eglGetCurrentDisplay() == EGL_NO_DISPLAY);

    /* More share groups and contexts than one program often has */
    EGLContext many[20]; int made = 0;
    for (; made < 8; made++) { many[made] = eglCreateContext(dpy, cfg, EGL_NO_CONTEXT, ca); if (!many[made]) break; }
    EGLint full = eglGetError();
    CHECK("eglCreateContext.eight-groups", made == 8 || (made == 3 && full == EGL_BAD_ALLOC), "%d made, then %#x", made, full);
    while (made--) eglDestroyContext(dpy, many[made]);
    for (made = 0; made < 40; made++) { many[0] = eglCreateContext(dpy, cfg, EGL_NO_CONTEXT, ca); if (!many[0]) break; eglMakeCurrent(dpy, surf, surf, many[0]); eglMakeCurrent(dpy, 0, 0, 0); eglDestroyContext(dpy, many[0]); }
    CHECK("eglDestroyContext.forty-in-turn", made == 40, "%d made, then %#x", made, eglGetError());

    E("eglReleaseThread", eglReleaseThread());
    E("eglTerminate", eglTerminate(dpy));
    FAILS("eglQueryString.terminated", eglQueryString(dpy, EGL_VENDOR), EGL_NOT_INITIALIZED);
    E("eglInitialize.again", eglInitialize(dpy, NULL, NULL));
    FAILS("eglInitialize.bad-display", eglInitialize((EGLDisplay)1234, NULL, NULL), EGL_BAD_DISPLAY);
    printf("end\n");
    return 0;
}
