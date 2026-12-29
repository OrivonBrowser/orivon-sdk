#version 450
// The tile shaders' rectangle, its colour carried to the fragment shader in a matrix and an array.
layout(push_constant) uniform P { vec4 box; float z; layout(offset = 32) vec4 color; } p;
layout(location = 0) out mat2 pair;
struct Two { vec4 first; vec4 second[1]; };
layout(location = 2) flat out Two parts;
void main() {
  vec2 c = vec2(gl_VertexIndex & 1, (gl_VertexIndex >> 1) & 1);
  pair = mat2(c, 1.0 - c);
  parts.first = p.color;
  parts.second[0] = vec4(0.25);
  gl_Position = vec4(p.box.xy + c * p.box.zw, p.z, 1.0);
}
