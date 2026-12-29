// Buffers as OpenGL ES lets a program use them and WebGL does not: one buffer as indices and as vertices, copies
// between the two, fixed point attributes. Every line is "<id> <what was seen>"; Mesa's lines are the expectation.
#include "../es/common.h"
#include "../es/check.h"

static GLuint shader(GLenum kind, const char *source) {
	GLuint s = glCreateShader(kind);
	glShaderSource(s, 1, &source, NULL);
	glCompileShader(s);
	return s;
}
static void read16(const char *id, GLenum target) {
	const unsigned short *v = glMapBufferRange(target, 0, 12, GL_MAP_READ_BIT);
	printf("%s", id);
	for (int i = 0; v && i < 6; i++) printf(" %u", v[i]);
	if (v) glUnmapBuffer(target);
	printf(" e%x\n", err());
}
static void seen(const char *id) {
	unsigned char p[4] = {0};
	glReadPixels(32, 32, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, p);
	printf("%s %d %d e%x\n", id, p[0], p[1], err());
	glClear(GL_COLOR_BUFFER_BIT);
}
int main(void) {
	start(3);
	glViewport(0, 0, 64, 64);
	GLuint show = glCreateProgram();
	glAttachShader(show, shader(GL_VERTEX_SHADER, "#version 300 es\nin vec2 at;void main(){gl_Position=vec4(at,0,1);}"));
	glAttachShader(show, shader(GL_FRAGMENT_SHADER, "#version 300 es\nprecision highp float;out vec4 o;void main(){o=vec4(0,1,0,1);}"));
	glLinkProgram(show);
	glUseProgram(show);
	glClearColor(0, 0, 0, 1); glClear(GL_COLOR_BUFFER_BIT);
	const unsigned short three[6] = {0, 1, 2, 3, 4, 5};
	const float corners[6] = {-1, -1, 3, -1, -1, 3};
	const int fixed[6] = {-65536, -65536, 196608, -65536, -65536, 196608};
	GLuint index, vertex, both, fx;
	glGenBuffers(1, &index); glGenBuffers(1, &vertex); glGenBuffers(1, &both); glGenBuffers(1, &fx);
	glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, index); glBufferData(GL_ELEMENT_ARRAY_BUFFER, sizeof three, three, GL_STATIC_DRAW);
	glBindBuffer(GL_ARRAY_BUFFER, vertex); glBufferData(GL_ARRAY_BUFFER, 24, NULL, GL_STATIC_DRAW);
	// Copies between an index buffer and a vertex buffer, both ways, and ranges outside them.
	glCopyBufferSubData(GL_ELEMENT_ARRAY_BUFFER, GL_ARRAY_BUFFER, 0, 0, 12); read16("copy.to-vertex", GL_ARRAY_BUFFER);
	glCopyBufferSubData(GL_ARRAY_BUFFER, GL_ELEMENT_ARRAY_BUFFER, 2, 0, 4); read16("copy.to-index", GL_ELEMENT_ARRAY_BUFFER);
	glCopyBufferSubData(GL_ARRAY_BUFFER, GL_ELEMENT_ARRAY_BUFFER, -2, 0, 4); printf("copy.from-negative e%x\n", err());
	glCopyBufferSubData(GL_ARRAY_BUFFER, GL_ELEMENT_ARRAY_BUFFER, 0, -2, 4); printf("copy.to-negative e%x\n", err());
	glCopyBufferSubData(GL_ARRAY_BUFFER, GL_ELEMENT_ARRAY_BUFFER, 0, 0, -4); printf("copy.size-negative e%x\n", err());
	glCopyBufferSubData(GL_ARRAY_BUFFER, GL_ELEMENT_ARRAY_BUFFER, 8, 0, 8); printf("copy.from-past e%x\n", err());
	glCopyBufferSubData(GL_ARRAY_BUFFER, GL_ELEMENT_ARRAY_BUFFER, 0, 8, 8); printf("copy.to-past e%x\n", err());
	// One buffer for both: corners and, behind them, the indices.
	glBindBuffer(GL_ARRAY_BUFFER, both); glBufferData(GL_ARRAY_BUFFER, 36, NULL, GL_STATIC_DRAW);
	glBufferSubData(GL_ARRAY_BUFFER, 0, 24, corners); glBufferSubData(GL_ARRAY_BUFFER, 24, 6, three);
	glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, both);
	glVertexAttribPointer(0, 2, GL_FLOAT, 0, 0, 0); glEnableVertexAttribArray(0);
	glDrawElements(GL_TRIANGLES, 3, GL_UNSIGNED_SHORT, (void *)24); seen("both.draw");
	glBufferData(GL_ELEMENT_ARRAY_BUFFER, 36, NULL, GL_STATIC_DRAW);
	glBufferSubData(GL_ELEMENT_ARRAY_BUFFER, 0, 24, corners); glBufferSubData(GL_ELEMENT_ARRAY_BUFFER, 24, 6, three);
	glDrawElements(GL_TRIANGLES, 3, GL_UNSIGNED_SHORT, (void *)24); seen("both.again-through-index");
	glBindBuffer(GL_ARRAY_BUFFER, vertex); glBufferData(GL_ARRAY_BUFFER, 24, corners, GL_STATIC_DRAW);
	glCopyBufferSubData(GL_ARRAY_BUFFER, GL_ELEMENT_ARRAY_BUFFER, 0, 0, 24); printf("both.copy-in e%x\n", err());
	glBindBuffer(GL_ARRAY_BUFFER, both); glVertexAttribPointer(0, 2, GL_FLOAT, 0, 0, 0);
	glDrawElements(GL_TRIANGLES, 3, GL_UNSIGNED_SHORT, (void *)24); seen("both.after-copy");
	glDeleteBuffers(1, &both);
	glDisableVertexAttribArray(0);
	// Fixed point, changed after the first draw, then given by two buffers in turn.
	glBindBuffer(GL_ARRAY_BUFFER, fx); glBufferData(GL_ARRAY_BUFFER, 24, fixed, GL_STATIC_DRAW);
	glVertexAttribPointer(0, 2, GL_FIXED, 0, 0, 0); glEnableVertexAttribArray(0);
	glDrawArrays(GL_TRIANGLES, 0, 3); seen("fixed.draw");
	glDrawArrays(GL_TRIANGLES, 0, 3); seen("fixed.again");
	const int nothing[6] = {0};
	glBufferSubData(GL_ARRAY_BUFFER, 0, 24, nothing); glDrawArrays(GL_TRIANGLES, 0, 3); seen("fixed.changed");
	glBufferSubData(GL_ARRAY_BUFFER, 0, 24, fixed); glDrawArrays(GL_TRIANGLES, 0, 3); seen("fixed.back");
	glEnable(GL_PRIMITIVE_RESTART_FIXED_INDEX); glDrawArrays(GL_TRIANGLES, 0, 3); seen("restart.on");
	printf("end\n");
	return 0;
}
