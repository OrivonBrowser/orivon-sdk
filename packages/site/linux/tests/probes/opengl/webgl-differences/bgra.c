// Pictures in the BGRA byte order: uploaded whole, in part, from a buffer and with skipped rows, stored, and read back.
// Then one and two channels. Mesa's lines are the expectation.
#include "../es/common.h"
#include "../es/check.h"
#define BGRA 0x80E1
#define BGRA8 0x93A1

static GLuint fbo;
static void seen(const char *id, GLuint t) {
	unsigned px[4] = {0}; GLenum e = err();
	glBindFramebuffer(GL_FRAMEBUFFER, fbo); glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, t, 0);
	glReadPixels(0, 0, 2, 2, GL_RGBA, GL_UNSIGNED_BYTE, px);
	printf("%s e%x %08x %08x %08x %08x e%x\n", id, e, px[0], px[1], px[2], px[3], err());
	glBindFramebuffer(GL_FRAMEBUFFER, 0);
}
static GLuint fresh(void) {
	GLuint t; glGenTextures(1, &t); glBindTexture(GL_TEXTURE_2D, t);
	glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
	return t;
}
int main(void) {
	start(3);
	const unsigned px[4] = {0x80112233u, 0xff445566u, 0x00778899u, 0xffaabbccu};
	unsigned wide[16]; for (int i = 0; i < 16; i++) wide[i] = 0xff000000u + i * 0x010203u;
	printf("announced %d %d %d\n", !!strstr((const char *)glGetString(GL_EXTENSIONS), "GL_EXT_texture_rg"), !!strstr((const char *)glGetString(GL_EXTENSIONS), "GL_EXT_texture_format_BGRA8888"), !!strstr((const char *)glGetString(GL_EXTENSIONS), "GL_EXT_read_format_bgra"));
	glGenFramebuffers(1, &fbo);
	GLuint t = fresh();
	glTexImage2D(GL_TEXTURE_2D, 0, BGRA, 2, 2, 0, BGRA, GL_UNSIGNED_BYTE, px); seen("image.bgra", t);
	t = fresh(); glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, 2, 2, 0, BGRA, GL_UNSIGNED_BYTE, px); seen("image.rgba8", t);
	t = fresh(); glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, 2, 2, 0, BGRA, GL_UNSIGNED_BYTE, px); seen("image.rgba", t);
	t = fresh(); glTexImage2D(GL_TEXTURE_2D, 0, BGRA, 2, 2, 0, BGRA, GL_UNSIGNED_BYTE, NULL);
	glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, 2, 2, BGRA, GL_UNSIGNED_BYTE, px); seen("part", t);
	glTexSubImage2D(GL_TEXTURE_2D, 0, 1, 1, 1, 1, BGRA, GL_UNSIGNED_BYTE, wide + 5); seen("part.one", t);
	glPixelStorei(GL_UNPACK_ROW_LENGTH, 4); glPixelStorei(GL_UNPACK_SKIP_ROWS, 1); glPixelStorei(GL_UNPACK_SKIP_PIXELS, 2);
	glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, 2, 2, BGRA, GL_UNSIGNED_BYTE, wide); seen("part.skipped", t);
	GLuint b; glGenBuffers(1, &b); glBindBuffer(GL_PIXEL_UNPACK_BUFFER, b); glBufferData(GL_PIXEL_UNPACK_BUFFER, sizeof wide, wide, GL_STREAM_DRAW);
	glPixelStorei(GL_UNPACK_ROW_LENGTH, 0); glPixelStorei(GL_UNPACK_SKIP_ROWS, 0); glPixelStorei(GL_UNPACK_SKIP_PIXELS, 0);
	glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, 2, 2, BGRA, GL_UNSIGNED_BYTE, (void *)8); seen("part.buffer", t);
	glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, 2, 2, BGRA, GL_UNSIGNED_BYTE, (void *)60); printf("part.buffer-past e%x\n", err());
	glBindBuffer(GL_PIXEL_UNPACK_BUFFER, 0);
	t = fresh(); glTexStorage2D(GL_TEXTURE_2D, 1, BGRA8, 2, 2);
	glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, 2, 2, BGRA, GL_UNSIGNED_BYTE, px); seen("storage", t);
	t = fresh(); glTexImage2D(GL_TEXTURE_2D, 0, GL_RGB, 2, 2, 0, BGRA, GL_UNSIGNED_BYTE, px); printf("image.rgb e%x\n", err());
	t = fresh(); glTexImage2D(GL_TEXTURE_2D, 0, BGRA, 2, 2, 0, BGRA, GL_FLOAT, px); printf("image.float e%x\n", err());
	// One and two channels by their unsized names (GL_EXT_texture_rg), which Qt uploads its 8-bit pictures with.
	const unsigned char red[4] = {10, 20, 30, 40}, two[8] = {1, 2, 3, 4, 5, 6, 7, 8}; const float half[4] = {0.5f, 1, 0, 0.25f};
	glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
	t = fresh(); glTexImage2D(GL_TEXTURE_2D, 0, GL_RED, 2, 2, 0, GL_RED, GL_UNSIGNED_BYTE, red); seen("red", t);
	glTexSubImage2D(GL_TEXTURE_2D, 0, 1, 0, 1, 1, GL_RED, GL_UNSIGNED_BYTE, red); seen("red.part", t);
	t = fresh(); glTexImage2D(GL_TEXTURE_2D, 0, GL_RG, 2, 2, 0, GL_RG, GL_UNSIGNED_BYTE, two); seen("red-green", t);
	t = fresh(); glTexImage2D(GL_TEXTURE_2D, 0, GL_RED, 2, 2, 0, GL_RED, GL_FLOAT, half); printf("red.float e%x\n", err());
	glClearColor(1, 0.5f, 0, 1); glClear(GL_COLOR_BUFFER_BIT);
	unsigned back[3] = {0, 0, 7}; glReadPixels(3, 3, 2, 1, BGRA, GL_UNSIGNED_BYTE, back);
	printf("read e%x %08x %08x %x\n", err(), back[0], back[1], back[2]);
	unsigned rows[8] = {0}; glPixelStorei(GL_PACK_ROW_LENGTH, 3); glPixelStorei(GL_PACK_SKIP_PIXELS, 1);
	glReadPixels(0, 0, 1, 2, BGRA, GL_UNSIGNED_BYTE, rows); printf("read.rows e%x", err());
	for (int i = 0; i < 6; i++) printf(" %08x", rows[i]);
	glPixelStorei(GL_PACK_ROW_LENGTH, 0); glPixelStorei(GL_PACK_SKIP_PIXELS, 0);
	glReadPixels(0, 0, 0, 0x7fffffff, BGRA, GL_UNSIGNED_BYTE, rows); printf("\nread.no-width e%x\n", err());
	GLuint pack; glGenBuffers(1, &pack); glBindBuffer(GL_PIXEL_PACK_BUFFER, pack); glBufferData(GL_PIXEL_PACK_BUFFER, 16, wide, GL_STREAM_READ);
	glReadPixels(0, 0, 2, 1, BGRA, GL_UNSIGNED_BYTE, (void *)4); printf("read.buffer e%x", err());
	const unsigned *in = glMapBufferRange(GL_PIXEL_PACK_BUFFER, 0, 16, GL_MAP_READ_BIT); for (int i = 0; in && i < 4; i++) printf(" %08x", in[i]);
	glUnmapBuffer(GL_PIXEL_PACK_BUFFER); glReadPixels(0, 0, 2, 2, BGRA, GL_UNSIGNED_BYTE, (void *)4); printf("\nread.buffer-past e%x\nend\n", err());
	return 0;
}
