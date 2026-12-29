#version 450
layout(location = 0) out vec3 c;
// Two triangles that overlap, the red one at z 0.2 and then the green one at z 0.6.
void main() {
  int t = gl_VertexIndex / 3, k = gl_VertexIndex % 3;
  vec2 p[3] = vec2[](vec2(0.0, -0.7), vec2(0.7, 0.6), vec2(-0.6, 0.5));
  gl_Position = vec4(p[k] + vec2(float(t) * 0.25, 0.0), t == 0 ? 0.2 : 0.6, 1.0);
  c = t == 0 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
}
