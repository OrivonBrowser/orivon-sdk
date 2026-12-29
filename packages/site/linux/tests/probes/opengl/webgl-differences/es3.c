// OpenGL ES 3 paths no other probe takes: swizzles, uniform blocks, transform feedback, mapped buffers, aliased
// attributes. Every line is "<id> <what was seen>"; Mesa's lines are the expectation.
#include "../es/common.h"
#include "../es/check.h"

static GLuint shader(GLenum kind, const char *source) {
	GLuint s = glCreateShader(kind);
	glShaderSource(s, 1, &source, NULL);
	glCompileShader(s);
	GLint ok; glGetShaderiv(s, GL_COMPILE_STATUS, &ok);
	if (!ok) { char log[512]; glGetShaderInfoLog(s, 512, NULL, log); printf("compile %s\n", log); }
	return s;
}
static GLuint program(const char *vs, const char *fs, const char **varyings, int count, GLenum mode) {
	GLuint p = glCreateProgram();
	glAttachShader(p, shader(GL_VERTEX_SHADER, vs));
	glAttachShader(p, shader(GL_FRAGMENT_SHADER, fs));
	if (count) glTransformFeedbackVaryings(p, count, varyings, mode);
	glLinkProgram(p);
	GLint ok; glGetProgramiv(p, GL_LINK_STATUS, &ok);
	printf("link %d\n", ok);
	return p;
}
#define QUAD "#version 300 es\nvoid main(){gl_Position=vec4(float((gl_VertexID&1)*4-1),float((gl_VertexID&2)*2-1),0,1);}\n"
#define HEAD "#version 300 es\nprecision highp float;precision highp int;precision highp sampler2DArray;precision highp sampler3D;out vec4 o;\n"
static void pixel(const char *id) {
	unsigned char p[4] = {9, 9, 9, 9};
	glReadPixels(32, 32, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, p);
	printf("%s %d %d %d %d e%x\n", id, p[0], p[1], p[2], p[3], err());
}
static void draw(const char *id) { glClearColor(0, 0, 0, 0); glClear(GL_COLOR_BUFFER_BIT); glDrawArrays(GL_TRIANGLES, 0, 3); pixel(id); }

static void swizzles(void) {
	const unsigned char texel[4] = {200, 100, 50, 25};
	struct { const char *id; GLenum internal, format; } formats[] = {{"rgba", GL_RGBA, GL_RGBA}, {"lum", GL_LUMINANCE, GL_LUMINANCE}, {"alpha", GL_ALPHA, GL_ALPHA}, {"la", GL_LUMINANCE_ALPHA, GL_LUMINANCE_ALPHA}, {"rg8", GL_RG8, GL_RG}};
	GLuint flat = program(QUAD, HEAD "uniform sampler2D t;void main(){o=texture(t,vec2(0.5));}", 0, 0, 0);
	GLuint array = program(QUAD, HEAD "uniform sampler2DArray t;void main(){o=texture(t,vec3(0.5,0.5,0));}", 0, 0, 0);
	GLuint cube = program(QUAD, HEAD "uniform samplerCube t;void main(){o=texture(t,vec3(1,0,0));}", 0, 0, 0);
	GLuint deep = program(QUAD, HEAD "uniform sampler3D t;void main(){o=texture(t,vec3(0.5));}", 0, 0, 0);
	GLuint fetch = program(QUAD, HEAD "uniform sampler2D t;vec4 look(sampler2D s){return texelFetch(s,ivec2(0),0)+textureLod(s,vec2(0.5),0.0)*0.0+textureProj(s,vec3(0.5,0.5,1.0))*0.0;}void main(){o=look(t);}", 0, 0, 0);
	const GLint sw[][4] = {{GL_RED, GL_GREEN, GL_BLUE, GL_ALPHA}, {GL_BLUE, GL_ONE, GL_RED, GL_ZERO}, {GL_ALPHA, GL_ALPHA, GL_GREEN, GL_ONE}};
	for (unsigned f = 0; f < 5; f++) for (unsigned k = 0; k < 3; k++) for (int kind = 0; kind < 5; kind++) {
		GLenum target = kind == 1 ? GL_TEXTURE_2D_ARRAY : kind == 2 ? GL_TEXTURE_CUBE_MAP : kind == 3 ? GL_TEXTURE_3D : GL_TEXTURE_2D;
		if (kind && kind < 4 && f > 1) continue;
		GLuint t; glGenTextures(1, &t); glBindTexture(target, t);
		glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
		if (kind == 1 || kind == 3) glTexImage3D(target, 0, formats[f].internal, 1, 1, 1, 0, formats[f].format, GL_UNSIGNED_BYTE, texel);
		else if (kind == 2) for (int face = 0; face < 6; face++) glTexImage2D(GL_TEXTURE_CUBE_MAP_POSITIVE_X + face, 0, formats[f].internal, 1, 1, 0, formats[f].format, GL_UNSIGNED_BYTE, texel);
		else glTexImage2D(target, 0, formats[f].internal, 1, 1, 0, formats[f].format, GL_UNSIGNED_BYTE, texel);
		glTexParameteri(target, GL_TEXTURE_MIN_FILTER, GL_NEAREST); glTexParameteri(target, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
		const GLenum names[4] = {GL_TEXTURE_SWIZZLE_R, GL_TEXTURE_SWIZZLE_G, GL_TEXTURE_SWIZZLE_B, GL_TEXTURE_SWIZZLE_A};
		for (int c = 0; c < 4; c++) glTexParameteri(target, names[c], sw[k][c]);
		GLint got = 0; glGetTexParameteriv(target, GL_TEXTURE_SWIZZLE_G, &got);
		glUseProgram(kind == 1 ? array : kind == 2 ? cube : kind == 3 ? deep : kind == 4 ? fetch : flat);
		char id[64]; snprintf(id, sizeof id, "swizzle.%s.%u.%d g%x", formats[f].id, k, kind, got);
		draw(id);
		glDeleteTextures(1, &t);
	}
}
static void blocks(void) {
	GLuint p = program(QUAD, HEAD "layout(std140) uniform B{float a;vec3 v;mat3 m;float arr[3];};uniform pick{int i;};void main(){vec4 c[4]=vec4[4](vec4(a,v.x,v.y,v.z),vec4(m[0].x,m[1].y,m[2].z,1),vec4(arr[0],arr[1],arr[2],1),vec4(a));o=c[i];}", 0, 0, 0);
	GLuint block = glGetUniformBlockIndex(p, "B"), picks = glGetUniformBlockIndex(p, "pick");
	GLint size = 0, align = 0; glGetActiveUniformBlockiv(p, block, GL_UNIFORM_BLOCK_DATA_SIZE, &size);
	glGetIntegerv(GL_UNIFORM_BUFFER_OFFSET_ALIGNMENT, &align);
	const char *names[] = {"a", "v", "m", "arr", "none"}; GLuint indices[5]; glGetUniformIndices(p, 5, names, indices);
	GLint offsets[4], strides[4]; glGetActiveUniformsiv(p, 4, indices, GL_UNIFORM_OFFSET, offsets); glGetActiveUniformsiv(p, 4, indices, GL_UNIFORM_ARRAY_STRIDE, strides);
	char name[32]; GLsizei len; glGetActiveUniformBlockName(p, block, 32, &len, name);
	printf("blocks.layout size %d %s offsets %d %d %d %d stride %d none %d\n", size, name, offsets[0], offsets[1], offsets[2], offsets[3], strides[3], indices[4] == GL_INVALID_INDEX);
	glUniformBlockBinding(p, block, 3); glUniformBlockBinding(p, picks, 5);
	int at = 512; float data[256] = {0};
	float *d = data;
	d[offsets[0] / 4] = 0.2f; d[offsets[1] / 4] = 0.4f; d[offsets[1] / 4 + 1] = 0.6f; d[offsets[1] / 4 + 2] = 0.8f;
	for (int i = 0; i < 3; i++) { d[offsets[2] / 4 + i * 4 + i] = 0.3f * (i + 1); d[offsets[3] / 4 + i * strides[3] / 4] = 0.1f * (i + 2); }
	GLuint b[2]; glGenBuffers(2, b);
	glBindBuffer(GL_UNIFORM_BUFFER, b[0]); glBufferData(GL_UNIFORM_BUFFER, 2048, NULL, GL_DYNAMIC_DRAW);
	glBufferSubData(GL_UNIFORM_BUFFER, at, size, data);
	glBindBufferRange(GL_UNIFORM_BUFFER, 3, b[0], at, size);
	glBindBuffer(GL_UNIFORM_BUFFER, b[1]); int pick[4] = {0}; glBufferData(GL_UNIFORM_BUFFER, sizeof pick, pick, GL_DYNAMIC_DRAW);
	glBindBufferBase(GL_UNIFORM_BUFFER, 5, b[1]);
	glUseProgram(p);
	for (int i = 0; i < 4; i++) {
		pick[0] = i; glBindBuffer(GL_UNIFORM_BUFFER, b[1]); glBufferSubData(GL_UNIFORM_BUFFER, 0, 4, pick);
		char id[32]; snprintf(id, sizeof id, "blocks.pick.%d", i); draw(id);
	}
	float one = 1.0f; glBindBuffer(GL_UNIFORM_BUFFER, b[0]); glBufferSubData(GL_UNIFORM_BUFFER, at + offsets[0], 4, &one); draw("blocks.changed");
	glBindBufferRange(GL_UNIFORM_BUFFER, 3, b[0], 3, size); printf("blocks.unaligned %x\n", err());
	GLint bound = 0, start = 0; glGetIntegeri_v(GL_UNIFORM_BUFFER_BINDING, 3, &bound); glGetIntegeri_v(GL_UNIFORM_BUFFER_START, 3, &start);
	printf("blocks.binding %d %d e%x\n", bound != 0, start, err());
	GLint64 sz = 0; glGetInteger64i_v(GL_UNIFORM_BUFFER_SIZE, 3, &sz); printf("blocks.size %d e%x\n", (int)sz == size, err());
	glDeleteBuffers(2, b); draw("blocks.deleted"); (void)align;
}
static void read_buffer(const char *id, GLenum target, int count) {
	const float *f = glMapBufferRange(target, 0, count * 4, GL_MAP_READ_BIT);
	printf("%s", id);
	for (int i = 0; f && i < count; i++) printf(" %g", f[i]);
	void *at = NULL; glGetBufferPointerv(target, GL_BUFFER_MAP_POINTER, &at);
	GLint mapped = 0, length = 0; glGetBufferParameteriv(target, GL_BUFFER_MAPPED, &mapped); glGetBufferParameteriv(target, GL_BUFFER_MAP_LENGTH, &length);
	printf(" mapped %d %d %d", at == (const void *)f, mapped, length);
	printf(" unmap %d e%x\n", f ? glUnmapBuffer(target) : -1, err());
}
static void feedback(void) {
	const char *vary[] = {"a", "b"};
	const char *vs = "#version 300 es\nout float a;out vec2 b;void main(){a=float(gl_VertexID)*2.0;b=vec2(gl_VertexID,7);gl_Position=vec4(0,0,0,1);gl_PointSize=1.0;}";
	for (int separate = 0; separate < 2; separate++) {
		GLuint p = program(vs, HEAD "void main(){o=vec4(1);}", vary, 2, separate ? GL_SEPARATE_ATTRIBS : GL_INTERLEAVED_ATTRIBS);
		GLsizei len, size; GLenum type; char name[16]; glGetTransformFeedbackVarying(p, 1, 16, &len, &size, &type, name);
		printf("feedback.varying %s %d %x\n", name, size, type);
		GLuint tf, b[2], q[2]; glGenTransformFeedbacks(1, &tf); glBindTransformFeedback(GL_TRANSFORM_FEEDBACK, tf);
		glGenBuffers(2, b);
		for (int i = 0; i < 1 + separate; i++) { glBindBufferBase(GL_TRANSFORM_FEEDBACK_BUFFER, i, b[i]); glBufferData(GL_TRANSFORM_FEEDBACK_BUFFER, 256, NULL, GL_STATIC_READ); }
		glGenQueries(2, q); glUseProgram(p); glEnable(GL_RASTERIZER_DISCARD);
		glBeginQuery(GL_TRANSFORM_FEEDBACK_PRIMITIVES_WRITTEN, q[0]);
		glBeginTransformFeedback(GL_POINTS);
		glDrawArrays(GL_POINTS, 0, 3);
		glPauseTransformFeedback(); glDrawArrays(GL_POINTS, 10, 2);
		GLint active = 0, paused = 0; glGetIntegerv(GL_TRANSFORM_FEEDBACK_ACTIVE, &active); glGetIntegerv(GL_TRANSFORM_FEEDBACK_PAUSED, &paused);
		glResumeTransformFeedback(); glDrawArrays(GL_POINTS, 5, 2);
		glBeginTransformFeedback(GL_POINTS); printf("feedback.twice %x active %d paused %d\n", err(), active, paused);
		glEndTransformFeedback(); glEndQuery(GL_TRANSFORM_FEEDBACK_PRIMITIVES_WRITTEN); glDisable(GL_RASTERIZER_DISCARD);
		GLuint written = 0, ready = 0;
		for (int i = 0; i < 1000000 && !ready; i++) glGetQueryObjectuiv(q[0], GL_QUERY_RESULT_AVAILABLE, &ready);
		glGetQueryObjectuiv(q[0], GL_QUERY_RESULT, &written);
		printf("feedback.written %u isTF %d isQ %d e%x\n", written, glIsTransformFeedback(tf), glIsQuery(q[0]), err());
		glBindBuffer(GL_ARRAY_BUFFER, b[0]); read_buffer("feedback.first", GL_ARRAY_BUFFER, separate ? 6 : 16);
		if (separate) { glBindBuffer(GL_ARRAY_BUFFER, b[1]); read_buffer("feedback.second", GL_ARRAY_BUFFER, 10); }
		glBindTransformFeedback(GL_TRANSFORM_FEEDBACK, 0); glDeleteTransformFeedbacks(1, &tf); glDeleteBuffers(2, b); glDeleteQueries(2, q);
	}
}
static void buffers(void) {
	GLuint b[2]; glGenBuffers(2, b);
	float init[8] = {1, 2, 3, 4, 5, 6, 7, 8};
	glBindBuffer(GL_COPY_READ_BUFFER, b[0]); glBufferData(GL_COPY_READ_BUFFER, sizeof init, init, GL_STATIC_DRAW);
	glBindBuffer(GL_COPY_WRITE_BUFFER, b[1]); glBufferData(GL_COPY_WRITE_BUFFER, sizeof init, NULL, GL_STATIC_DRAW);
	glCopyBufferSubData(GL_COPY_READ_BUFFER, GL_COPY_WRITE_BUFFER, 8, 4, 16);
	read_buffer("buffer.copied", GL_COPY_WRITE_BUFFER, 8);
	float *w = glMapBufferRange(GL_COPY_WRITE_BUFFER, 8, 16, GL_MAP_WRITE_BIT | GL_MAP_FLUSH_EXPLICIT_BIT);
	printf("buffer.map %d", w != NULL);
	if (w) { for (int i = 0; i < 4; i++) w[i] = 90 + i; glFlushMappedBufferRange(GL_COPY_WRITE_BUFFER, 4, 8); printf(" e%x", err()); glFlushMappedBufferRange(GL_COPY_WRITE_BUFFER, 12, 8); printf(" over %x", err()); glUnmapBuffer(GL_COPY_WRITE_BUFFER); }
	printf("\n");
	read_buffer("buffer.flushed", GL_COPY_WRITE_BUFFER, 8);
	w = glMapBufferRange(GL_COPY_WRITE_BUFFER, 0, 16, GL_MAP_WRITE_BIT | GL_MAP_INVALIDATE_RANGE_BIT);
	if (w) { for (int i = 0; i < 4; i++) w[i] = 40 + i; }
	printf("buffer.again %d %x", glMapBufferRange(GL_COPY_WRITE_BUFFER, 0, 4, GL_MAP_READ_BIT) == NULL, err());
	printf(" copy-mapped"); glCopyBufferSubData(GL_COPY_READ_BUFFER, GL_COPY_WRITE_BUFFER, 0, 0, 4); printf(" %x\n", err());
	glUnmapBuffer(GL_COPY_WRITE_BUFFER);
	read_buffer("buffer.invalidated", GL_COPY_WRITE_BUFFER, 8);
	glCopyBufferSubData(GL_COPY_WRITE_BUFFER, GL_COPY_WRITE_BUFFER, 0, 4, 8); printf("buffer.overlap %x\n", err());
	glCopyBufferSubData(GL_COPY_READ_BUFFER, GL_COPY_WRITE_BUFFER, 28, 0, 8); printf("buffer.past %x\n", err());
	glUnmapBuffer(GL_COPY_WRITE_BUFFER); printf("buffer.unmapped-twice %x\n", err());
	glDeleteBuffers(2, b);
}
static void aliased(void) {
	GLuint p = glCreateProgram();
	glAttachShader(p, shader(GL_VERTEX_SHADER, "#version 100\nattribute vec2 pos;attribute vec4 a;attribute vec4 b;uniform float which;varying vec4 v;void main(){if(which>0.5){v=b;}else{v=a;}gl_Position=vec4(pos,0,1);}"));
	glAttachShader(p, shader(GL_FRAGMENT_SHADER, "#version 100\nprecision mediump float;varying vec4 v;void main(){gl_FragColor=v;}"));
	glBindAttribLocation(p, 0, "pos"); glBindAttribLocation(p, 1, "a"); glBindAttribLocation(p, 1, "b");
	glLinkProgram(p);
	GLint ok; glGetProgramiv(p, GL_LINK_STATUS, &ok);
	printf("alias.link %d at %d %d e%x\n", ok, glGetAttribLocation(p, "a"), glGetAttribLocation(p, "b"), err());
	if (!ok) return;
	float quad[] = {-1, -1, 3, -1, -1, 3};
	glUseProgram(p); glVertexAttribPointer(0, 2, GL_FLOAT, 0, 0, quad); glEnableVertexAttribArray(0);
	glVertexAttrib4f(1, 0.2f, 0.4f, 0.6f, 0.8f);
	draw("alias.first"); glUniform1f(glGetUniformLocation(p, "which"), 1); draw("alias.second");
	glDisableVertexAttribArray(0);
}
static void clears(void) {
	const float f[4] = {0.1f, 0.2f, 0.3f, 0.4f}; const int i[1] = {3}; const unsigned u[4] = {1, 2, 3, 4};
	glClearBufferfv(GL_COLOR, 0, f); pixel("clear.fv");
	glClearBufferiv(GL_STENCIL, 0, i); glClearBufferfi(GL_DEPTH_STENCIL, 0, 0.5f, 2); printf("clear.depth %x\n", err());
	glClearBufferuiv(GL_COLOR, 0, u); printf("clear.wrong-type %x\n", err()); pixel("clear.after-wrong");
	glClearBufferfv(GL_DEPTH, 1, f); printf("clear.buffer-1 %x\n", err());
}
int main(void) {
	start(3);
	glViewport(0, 0, 64, 64);
	swizzles(); blocks(); feedback(); buffers(); aliased(); clears();
	printf("end\n");
	return 0;
}
