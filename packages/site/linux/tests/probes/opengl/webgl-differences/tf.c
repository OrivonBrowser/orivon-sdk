// A buffer written by transform feedback, read back and drawn from in the ways OpenGL ES allows, with the feedback
// binding still in place. Every line is "<id> <what was seen>"; Mesa's lines are the expectation.
#include "../es/common.h"
#include "../es/check.h"

static GLuint shader(GLenum kind, const char *source) {
	GLuint s = glCreateShader(kind);
	glShaderSource(s, 1, &source, NULL);
	glCompileShader(s);
	return s;
}
static GLuint program(const char *vs, const char *fs, const char *varying) {
	GLuint p = glCreateProgram();
	glAttachShader(p, shader(GL_VERTEX_SHADER, vs));
	glAttachShader(p, shader(GL_FRAGMENT_SHADER, fs));
	if (varying) glTransformFeedbackVaryings(p, 1, &varying, GL_INTERLEAVED_ATTRIBS);
	glLinkProgram(p);
	return p;
}
#define FS "#version 300 es\nprecision highp float;uniform vec4 c;out vec4 o;void main(){o=c;}"
static GLuint make, show;
// Three corners over the whole window, written by the feedback; 0 where a write did not happen.
static void write_corners(GLuint buffer) {
	glUseProgram(make); glEnable(GL_RASTERIZER_DISCARD);
	glBeginTransformFeedback(GL_POINTS); glDrawArrays(GL_POINTS, 0, 3); glEndTransformFeedback();
	glDisable(GL_RASTERIZER_DISCARD); (void)buffer;
}
static void read_at(const char *id, GLenum target) {
	const float *f = glMapBufferRange(target, 0, 24, GL_MAP_READ_BIT);
	printf("%s", id);
	for (int i = 0; f && i < 6; i++) printf(" %g", f[i]);
	if (f) glUnmapBuffer(target);
	printf(" e%x\n", err());
}
static void draw_from(const char *id, GLuint buffer) {
	unsigned char p[4] = {0};
	glUseProgram(show); glUniform4f(glGetUniformLocation(show, "c"), 0, 1, 0, 1);
	glBindBuffer(GL_ARRAY_BUFFER, buffer); glVertexAttribPointer(0, 2, GL_FLOAT, 0, 0, 0); glEnableVertexAttribArray(0);
	glClearColor(0, 0, 0, 1); glClear(GL_COLOR_BUFFER_BIT);
	glDrawArrays(GL_TRIANGLES, 0, 3);
	glReadPixels(32, 32, 1, 1, GL_RGBA, GL_UNSIGNED_BYTE, p);
	printf("%s %d %d e%x\n", id, p[0], p[1], err());
	glDisableVertexAttribArray(0);
}
int main(void) {
	start(3);
	glViewport(0, 0, 64, 64);
	make = program("#version 300 es\nout vec2 at;void main(){at=vec2(float((gl_VertexID&1)*4-1),float((gl_VertexID&2)*2-1));gl_Position=vec4(0,0,0,1);gl_PointSize=1.0;}", FS, "at");
	show = program("#version 300 es\nin vec2 at;void main(){gl_Position=vec4(at,0,1);}", FS, NULL);
	GLuint b[5]; glGenBuffers(5, b);
	for (int i = 0; i < 5; i++) { glBindBuffer(GL_ARRAY_BUFFER, b[i]); glBufferData(GL_ARRAY_BUFFER, 64, NULL, GL_DYNAMIC_COPY); }
	glBindBuffer(GL_ARRAY_BUFFER, 0);
	glBindBufferBase(GL_TRANSFORM_FEEDBACK_BUFFER, 0, b[0]); write_corners(b[0]);
	read_at("tf.read-at-feedback-target", GL_TRANSFORM_FEEDBACK_BUFFER);
	glBindBuffer(GL_ARRAY_BUFFER, b[0]); read_at("tf.read-at-array-target", GL_ARRAY_BUFFER);
	draw_from("tf.draw-still-bound", b[0]);
	write_corners(b[0]); printf("tf.write-again e%x\n", err());
	glBindBuffer(GL_ARRAY_BUFFER, b[0]); read_at("tf.read-after-again", GL_ARRAY_BUFFER);
	GLint bound = 0; glGetIntegeri_v(GL_TRANSFORM_FEEDBACK_BUFFER_BINDING, 0, &bound);
	printf("tf.binding-kept %d e%x\n", bound == (GLint)b[0], err());
	// Two buffers, each drawn from while the other is written, as particles are.
	glBindBufferBase(GL_TRANSFORM_FEEDBACK_BUFFER, 0, b[1]); write_corners(b[1]); draw_from("tf.ping", b[1]);
	glBindBufferBase(GL_TRANSFORM_FEEDBACK_BUFFER, 0, b[2]); write_corners(b[2]); draw_from("tf.pong", b[2]);
	draw_from("tf.ping-again", b[1]);
	// A feedback object keeps its buffer while the default one is used.
	GLuint tf; glGenTransformFeedbacks(1, &tf); glBindTransformFeedback(GL_TRANSFORM_FEEDBACK, tf);
	glBindBufferBase(GL_TRANSFORM_FEEDBACK_BUFFER, 0, b[3]); write_corners(b[3]);
	glBindBuffer(GL_ARRAY_BUFFER, b[3]); read_at("tf.object-still-bound", GL_ARRAY_BUFFER);
	draw_from("tf.object-draw-still-bound", b[3]);
	glBindTransformFeedback(GL_TRANSFORM_FEEDBACK, 0);
	draw_from("tf.object-unbound", b[3]);
	glBindTransformFeedback(GL_TRANSFORM_FEEDBACK, tf); write_corners(b[3]); printf("tf.object-again e%x\n", err());
	glBindTransformFeedback(GL_TRANSFORM_FEEDBACK, 0);
	printf("end\n");
	return 0;
}
