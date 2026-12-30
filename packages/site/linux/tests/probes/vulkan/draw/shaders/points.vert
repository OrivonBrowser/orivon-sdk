#version 450
// Eight places on two rows, for every topology: an index buffer may name them in any order.
layout(push_constant) uniform P { vec4 rect; vec4 color; vec4 z; } p;
layout(location = 0) out vec4 c;
void main() {
  int i = gl_VertexIndex;
  gl_Position = vec4(-0.9 + 0.55 * float(i / 2) + 0.05 * float(i % 2), (i % 2) == 0 ? -0.7 : 0.6, 0.5, 1);
  gl_PointSize = 1;
  c = p.color;
}
