/* glReadPixels with skipped pixels that carry a row past its end: every row moves along, as OpenGL ES says. */
#include "common.h"
#include "check.h"

int main(void) {
    start(3);
    glClearColor(1, 0, 0, 1);
    glClear(GL_COLOR_BUFFER_BIT);
    static unsigned char out[4096], want[4096];
    const int w = 3, h = 4, skip[] = {2, 5};
    for (int k = 0; k < 2; k++) {
        memset(out, 7, sizeof out);
        memset(want, 7, sizeof want);
        glPixelStorei(GL_PACK_SKIP_PIXELS, skip[k]);
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++) memcpy(want + ((size_t)y * w + skip[k] + x) * 4, "\xff\x00\x00\xff", 4);
        glReadPixels(0, 0, w, h, GL_RGBA, GL_UNSIGNED_BYTE, out);
        GLenum e = err();
        CHECK(k ? "pack.skip-long" : "pack.skip", e == GL_NO_ERROR && !memcmp(out, want, sizeof out), "error %#x, first bytes %d %d", e, out[0], out[skip[k] * 4]);
        GLuint pbo;
        glGenBuffers(1, &pbo);
        glBindBuffer(GL_PIXEL_PACK_BUFFER, pbo);
        glBufferData(GL_PIXEL_PACK_BUFFER, 256, want + 2048, GL_STATIC_READ);
        glReadPixels(0, 0, w, h, GL_RGBA, GL_UNSIGNED_BYTE, (void *)0);
        e = err();
        const unsigned char *m = glMapBufferRange(GL_PIXEL_PACK_BUFFER, 0, 256, GL_MAP_READ_BIT);
        CHECK(k ? "pack.skip-long-buffer" : "pack.skip-buffer", e == GL_NO_ERROR && m && !memcmp(m, want, 256), "error %#x", e);
        glUnmapBuffer(GL_PIXEL_PACK_BUFFER);
        glBindBuffer(GL_PIXEL_PACK_BUFFER, 0);
        glDeleteBuffers(1, &pbo);
    }
    GLint got = 0;
    glGetIntegerv(GL_PACK_SKIP_PIXELS, &got);
    CHECK("pack.skip-kept", got == 5, "%d", got);
    printf("end\n");
    return 0;
}
