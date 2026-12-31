#version 450
// Variables that share a location by their components, arrays among them.
layout(location = 0, component = 0) out vec2 a;
layout(location = 0, component = 2) out float b;
layout(location = 0, component = 3) out float c;
layout(location = 1, component = 1) out vec3 d[2];
layout(location = 1, component = 0) out float e[2];
layout(location = 3, component = 1) flat out uint f;
layout(location = 3, component = 3) flat out uint g;
void main() {
  int i = gl_VertexIndex % 6;
  vec2 k = vec2(i == 1 || i == 3 || i == 4 ? 1 : 0, i == 2 || i == 4 || i == 5 ? 1 : 0);
  gl_Position = vec4(k * 2 - 1, 0.5, 1);
  a = k; b = 1 - k.x; c = 0.25;
  d[0] = vec3(k, 0.5); d[1] = vec3(0.75, k.yx); e[0] = 0.125; e[1] = k.y;
  f = 51u; g = 102u;
}
