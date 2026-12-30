#version 450
// A rectangle over the whole target, coloured by what the vertex stage reads.
layout(set = 0, binding = 0, std430) readonly buffer A { uint a[]; };
layout(location = 0) out vec4 c;
void main() {
  int i = gl_VertexIndex % 6;
  vec2 k = vec2(i == 1 || i == 3 || i == 4 ? 1 : 0, i == 2 || i == 4 || i == 5 ? 1 : 0);
  gl_Position = vec4(k * 2.0 - 1.0, 0, 1);
  c = vec4(a[0], a[1], a[2], 255) / 255.0;
}
