#version 450
// A rectangle: offset and size in clip space, with a depth and coordinates across it.
layout(push_constant) uniform P { vec4 box; float z; } p;
layout(location = 0) out vec2 uv;
void main() {
  vec2 c = vec2(gl_VertexIndex & 1, (gl_VertexIndex >> 1) & 1);
  uv = c;
  gl_Position = vec4(p.box.xy + c * p.box.zw, p.z, 1.0);
}
