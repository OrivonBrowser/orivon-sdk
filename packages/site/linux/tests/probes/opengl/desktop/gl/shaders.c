/* Shaders that are GLSL 1.20 and no ESSL 3.00: each is compiled, linked and drawn over the frame. */
#include "probe.h"

static void run (const char *head, const char *fragment) {
  const char *vertex = "varying vec2 at;\nvoid main() { at = gl_Vertex.xy * 0.5 + 0.5; gl_Position = gl_Vertex; }\n";
  const char *parts[2] = { head, fragment };
  GLuint v = glCreateShader (GL_VERTEX_SHADER), f = glCreateShader (GL_FRAGMENT_SHADER), p = glCreateProgram ();
  GLint ok = 0;
  char log[600] = "";
  glShaderSource (v, 1, &vertex, NULL), glCompileShader (v);
  glShaderSource (f, 2, parts, NULL), glCompileShader (f);
  glGetShaderiv (f, GL_COMPILE_STATUS, &ok);
  if (!ok) glGetShaderInfoLog (f, sizeof log, NULL, log), printf ("note compile %s\n", log);
  glAttachShader (p, v), glAttachShader (p, f), glLinkProgram (p);
  glGetProgramiv (p, GL_LINK_STATUS, &ok);
  VAL ("linked %d", ok);
  if (!ok) glGetProgramInfoLog (p, sizeof log, NULL, log), printf ("note link %s\n", log);
  glUseProgram (p);
  glUniform1f (glGetUniformLocation (p, "half_"), 0.5f);
  glUniform2f (glGetUniformLocation (p, "size"), 2, 4);
  GLubyte texels[4][4] = { { 255, 0, 0, 255 }, { 0, 255, 0, 255 }, { 0, 0, 255, 255 }, { 255, 255, 0, 255 } };
  GLuint t[4];
  glGenTextures (4, t);
  for (int i = 0; i < 4; i++) {
    glActiveTexture (GL_TEXTURE0 + i), glBindTexture (GL_TEXTURE_2D, t[i]);
    glTexParameteri (GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
    glTexImage2D (GL_TEXTURE_2D, 0, GL_RGBA, 1, 1, 0, GL_RGBA, GL_UNSIGNED_BYTE, texels[i]);
  }
  glActiveTexture (GL_TEXTURE0);
  int units[4] = { 0, 1, 2, 3 };
  GLint where;
  if ((where = glGetUniformLocation (p, "light_tex")) >= 0) glUniform1iv (where, 2, units);
  if ((where = glGetUniformLocation (p, "tex")) >= 0) glUniform1iv (where, 2, units + 2);
  if ((where = glGetUniformLocation (p, "maps")) >= 0) glUniform1iv (where, 4, units);
  if ((where = glGetUniformLocation (p, "texture")) >= 0) glUniform1iv (where, 2, units);
  quad (-1, -1, 1, 1);
  picture ("drawn");
  glUseProgram (0);
  glDeleteProgram (p), glDeleteShader (v), glDeleteShader (f);
  glDeleteTextures (4, t);
}

#define CASE(name, text) static void name (void) { run ("#version 120\nvarying vec2 at;\n", text); }
CASE (pow_scalar, "vec3 pow(vec3 v, float p) { return v * p * 0.5; }\nvoid main() { gl_FragColor = vec4(pow(vec3(at, at.x), 2), 1); }\n")
CASE (int_min, "int min(int a, int b) { return a < b ? a : b; }\nint mod(int a, int b) { return a - a / b * b; }\nvoid main() { gl_FragColor = vec4(float(min(3, int(at.x * 8.0))) / 4.0, at.y, float(mod(7, 4)) / 4.0, 1); }\n")
CASE (mix_int, "vec3 mix(vec3 a, vec3 b, int k) { return k > 0 ? b : a; }\nvoid main() { gl_FragColor = vec4(mix(vec3(at, 0), vec3(1), 0), 1); }\n")
CASE (own_same, "float smoothstep(float a, float b, float x) { return x > a ? 0.75 : 0.25; }\nmat3 transpose(mat3 m) { return m; }\nvoid main() { mat3 m = transpose(mat3(at.x, 1, 0, 0, 0, 0, 0, 0, 0)); gl_FragColor = vec4(smoothstep(0.5, 1.0, at.x), m[0][1], 1, 1); }\n")
CASE (global_uniform, "uniform vec2 size;\nuniform float half_;\nconst float k = 2.0;\nvec2 px = 1.0 / size, twice = px * k;\nfloat h = half_ * 2, fixed_ = k * 0.25;\nvoid main() { gl_FragColor = vec4(twice.x * at.x, px.y * 2.0, h * fixed_, 1); }\n")
CASE (global_call, "float f(float x) { return x * 0.5; }\nuniform float half_;\nfloat g = f(half_);\nvoid main() { gl_FragColor = vec4(g, at, 1); }\n")
CASE (line_directive, "#line 1\n#define HALF 0.5\nvoid main() { float x = at.x * 2; gl_FragColor = vec4(max(x, 0), pow(x, 2) * HALF, clamp(x, 0, 1), 1); }\n#line 40 1\n")
CASE (paste, "#define NEVER(n) gl_Frag##n\nvoid main() { float x = at.x; gl_FragColor = vec4(max(x, 0), pow(x, 2), clamp(x, 0, 1), 1); }\n")
CASE (const_size, "const int N = 4;\nuniform sampler2D maps[N];\nvoid main() { vec4 c = vec4(0); for (int i = 0; i < N; i++) c += texture2D(maps[i], at) * 0.25; gl_FragColor = c; }\n")
CASE (names_inside, "uniform sampler2D light_tex[2];\nuniform sampler2D tex[2];\nvoid main() { vec4 c = vec4(0); for (int i = 0; i < 2; i++) c += texture2D(light_tex[i], at) * 0.25 + texture2D(tex[i], at) * 0.25; gl_FragColor = c; }\n")
CASE (named_texture, "uniform sampler2D texture[2];\nvoid main() { vec4 c = vec4(0); for (int i = 0; i < 2; i++) c += texture2D(texture[i], at, 0.0) * 0.5; gl_FragColor = c; }\n")
CASE (uniform_starts, "const float k = 0.5;\nconst vec3 all = vec3(0.25, k, k + 0.25);\nuniform vec4 tint = vec4(all.zyx, 1), other = vec4(0);\nuniform float a = 1, b = -k * 0.5 + 0.75;\nuniform int n = 7 / 2;\nuniform ivec2 pair = ivec2(3, 4.9);\nuniform bool on = true;\nvoid main() { gl_FragColor = on ? tint * b + other + vec4(0, a * 0.25, float(n) / 8.0, float(pair.y) / 8.0) : vec4(1); }\n")
CASE (uniform_starts_matrix, "uniform mat2 m = mat2(0.5), four = mat2(0.125, 0.25, 0.375, 0.5);\nuniform mat3x2 wide = mat3x2(0, 0.25, 0.5, 0.75, 1, 0.125);\nuniform mat4 big = mat4(mat2(0.25, 0.5, 0.75, 1));\nvoid main() { gl_FragColor = vec4(m * at + four[1] * 0.5, wide[1] * wide[2]) * 0.5 + big[0] * 0.5 + big[3] * 0.25; }\n")
CASE (uniform_starts_array, "uniform float w[3] = float[3](0.25, 0.5, 0.75);\nuniform vec2 v[2] = vec2[](vec2(0.5), vec2(0.25, 1));\nvoid main() { gl_FragColor = vec4(w[int(at.x * 3.0)], v[1], v[0].x + w[2] * at.y); }\n")
CASE (uniform_starts_mat4x4, "uniform mat4x4[2] m = mat4x4[2](mat4x4(1), mat4x4(0.5));\nvoid main() { mat4x4 n = mat4x4(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1); gl_FragColor = (m[1] * n) * vec4(at, 1, 2); }\n")
CASE (uniform_starts_set, "uniform float half_ = 1.0, left = 0.25;\nuniform vec2 size = vec2(0.5);\nvoid main() { gl_FragColor = vec4(half_, left, size / 8.0); }\n")
CASE (float_literals, "uniform float half_;\nvoid main() { float a = .5f, b = 5E-1F * half_, c = 16777.2165, d = 1.e0f; vec2 v = vec2(.25f, 2.5e-1); gl_FragColor = vec4(a, b + v.x, (c - 16777.0 * half_ * 2.0) * 2.0, d) * (v.y + 0.5); }\n")
CASE (version_named, "#ifndef __VERSION__\n#error no version\n#endif\n#if !defined(__VERSION__) || __VERSION__ < 120\n#error an older version\n#endif\nvoid main() { gl_FragColor = vec4(at, float(__VERSION__) / 240.0, 1); }\n")
CASE (draw_buffers_named, "void main() {\n#if GL_ARB_draw_buffers == 1\ngl_FragData[0] = vec4(0, 1, at.x, 1);\n#else\ngl_FragColor = vec4(1, 0, 0, 1);\n#endif\n}\n")
CASE (uniform_starts_unread, "uniform float w[4] = float[4](0.25, 0.5, 0.75, 1.0);\nuniform mat2x3 m[3] = mat2x3[3](mat2x3(0.5), mat2x3(0.25), mat2x3(1));\nvoid main() { gl_FragColor = vec4(w[1], w[0] * at.x, m[1][0].x, 1); }\n")
static void uniform_starts_short (void) {
  const char *text = "#version 120\nuniform float w[3] = float[2](0.25, 0.5);\nvoid main() { gl_FragColor = vec4(w[1]); }\n";
  GLuint f = glCreateShader (GL_FRAGMENT_SHADER);
  GLint ok = 0;
  glShaderSource (f, 1, &text, NULL), glCompileShader (f), glGetShaderiv (f, GL_COMPILE_STATUS, &ok);
  VAL ("compiled %d", ok);
  glDeleteShader (f);
}
#define P8(x) ((((((((x))))))))
#define TEXT_(x) #x
#define TEXT(x) TEXT_(x)
CASE (uniform_starts_deep, "uniform float a = " TEXT (P8 (P8 (P8 (P8 (P8 (P8 (0.5))))))) ";\nvoid main() { gl_FragColor = vec4(a, at, 1); }\n")

// A source given after the last compile is not the program's: what its uniforms begin with is not either.
static void uniform_starts_compiled (void) {
  const char *vertex = "void main() { gl_Position = gl_Vertex; }\n";
  const char *first = "#version 120\nuniform vec4 c = vec4(0.25, 0.5, 0.75, 1);\nvoid main() { gl_FragColor = c; }\n";
  const char *second = "#version 120\nuniform float c = 1.0;\nvoid main() { gl_FragColor = vec4(c); }\n";
  GLuint v = glCreateShader (GL_VERTEX_SHADER), f = glCreateShader (GL_FRAGMENT_SHADER), p = glCreateProgram ();
  GLint ok = 0;
  glShaderSource (v, 1, &vertex, NULL), glCompileShader (v);
  glShaderSource (f, 1, &first, NULL), glCompileShader (f), glShaderSource (f, 1, &second, NULL);
  glAttachShader (p, v), glAttachShader (p, f), glLinkProgram (p);
  glGetProgramiv (p, GL_LINK_STATUS, &ok);
  VAL ("linked %d error %04x", ok, glGetError ());
  glUseProgram (p), quad (-1, -1, 1, 1), picture ("compiled");
  glCompileShader (f), glLinkProgram (p), quad (-1, -1, 1, 1), picture ("compiled again");
  glUseProgram (0), glDeleteProgram (p), glDeleteShader (v), glDeleteShader (f);
}

// Linked again and again, as an engine does that binds its attributes once it knows them: each link's uniforms are its own.
static void linked_again (void) {
  static const char *names[] = { "first", "second", "third", "fourth", "fifth", "sixth" };
  const char *vertex = "void main() { gl_Position = gl_Vertex; }\n";
  GLuint v = glCreateShader (GL_VERTEX_SHADER), f = glCreateShader (GL_FRAGMENT_SHADER), p = glCreateProgram ();
  glShaderSource (v, 1, &vertex, NULL), glCompileShader (v), glAttachShader (p, v), glAttachShader (p, f);
  for (int i = 0; i < 24; i++) {
    char text[200];
    const char *source = text, *name = names[i % 6];
    snprintf (text, sizeof text, "uniform vec4 %s;\nvoid main() { gl_FragColor = %s; }\n", name, name);
    glShaderSource (f, 1, &source, NULL), glCompileShader (f), glLinkProgram (p), glUseProgram (p);
    glUniform4f (glGetUniformLocation (p, name), i / 24.0f, 0.5f, 1, 1);
    int there = 0;
    for (int k = 0; k < 6; k++) there += glGetUniformLocation (p, names[k]) >= 0;
    VAL ("link %d uniforms %d error %04x", i, there, glGetError ());
  }
  quad (-1, -1, 1, 1), picture ("linked again");
  glUseProgram (0), glDeleteProgram (p), glDeleteShader (v), glDeleteShader (f);
}

#define ENTRY(n) { #n, n }
static const struct probe_case cases[] = { ENTRY (pow_scalar), ENTRY (int_min), ENTRY (mix_int), ENTRY (own_same), ENTRY (global_uniform), ENTRY (global_call), ENTRY (line_directive), ENTRY (paste), ENTRY (const_size), ENTRY (names_inside), ENTRY (named_texture), ENTRY (uniform_starts), ENTRY (uniform_starts_matrix), ENTRY (uniform_starts_array), ENTRY (uniform_starts_mat4x4), ENTRY (uniform_starts_set), ENTRY (uniform_starts_unread), ENTRY (uniform_starts_short), ENTRY (uniform_starts_deep), ENTRY (uniform_starts_compiled), ENTRY (linked_again), ENTRY (float_literals), ENTRY (version_named), ENTRY (draw_buffers_named) };
int main (int argc, char **argv) { return probe_main (argc, argv, cases, sizeof cases / sizeof *cases, NULL); }
