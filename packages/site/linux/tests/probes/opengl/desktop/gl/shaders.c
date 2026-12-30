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

#define ENTRY(n) { #n, n }
static const struct probe_case cases[] = { ENTRY (pow_scalar), ENTRY (int_min), ENTRY (mix_int), ENTRY (own_same), ENTRY (global_uniform), ENTRY (global_call), ENTRY (line_directive), ENTRY (paste), ENTRY (const_size), ENTRY (names_inside), ENTRY (named_texture) };
int main (int argc, char **argv) { return probe_main (argc, argv, cases, sizeof cases / sizeof *cases, NULL); }
