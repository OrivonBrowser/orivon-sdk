#version 450
// A rectangle from two triangles, or any of six vertices when a topology reads them as points and lines.
layout(push_constant) uniform P { vec4 rect; vec4 color; vec4 z; } p;
layout(location = 0) out vec4 c;
void main() {
  int i = gl_VertexIndex % 6;
  vec2 k = vec2(i == 1 || i == 3 || i == 4 ? 1 : 0, i == 2 || i == 4 || i == 5 ? 1 : 0);
  gl_Position = vec4(mix(p.rect.xy, p.rect.zw, k), mix(p.z.x, p.z.y, k.x), 1);
  c = p.color;
}
