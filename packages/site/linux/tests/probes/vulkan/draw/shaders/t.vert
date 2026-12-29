#version 450
layout(location = 0) out vec2 uv;
void main() {
  vec2 k = vec2((gl_VertexIndex << 1) & 2, gl_VertexIndex & 2);
  uv = k;
  gl_Position = vec4(k * 2.0 - 1.0, 0.5, 1);
}
