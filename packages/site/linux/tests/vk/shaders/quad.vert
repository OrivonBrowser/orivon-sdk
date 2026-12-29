#version 450
layout(location = 0) out vec4 c;
void main() {
  vec2 corner = vec2(gl_VertexIndex & 1, (gl_VertexIndex >> 1) & 1);
  vec2 at = vec2(-0.9) + vec2(gl_InstanceIndex) * 0.35 + corner * 0.7;
  gl_Position = vec4(at, 0.5, 1.0);
  c = vec4(float(gl_InstanceIndex & 1), float((gl_InstanceIndex >> 1) & 1), 0.5, 0.6);
}
