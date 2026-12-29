#version 450
// The tile shaders' rectangle, cut along a slanted line by a clip distance.
layout(push_constant) uniform P { vec4 box; float z; } p;
out gl_PerVertex { vec4 gl_Position; float gl_ClipDistance[1]; };
void main() {
  vec2 c = vec2(gl_VertexIndex & 1, (gl_VertexIndex >> 1) & 1);
  gl_Position = vec4(p.box.xy + c * p.box.zw, p.z, 1.0);
  gl_ClipDistance[0] = gl_Position.x + 0.5 * gl_Position.y;
}
