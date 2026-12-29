#version 450
layout(set = 0, binding = 0) uniform sampler2D t[3];
layout(set = 0, binding = 1) uniform U { vec4 v; } u[2];
layout(location = 0) in vec2 uv;
layout(location = 0) out vec4 o;
void main() {
  vec4 c = uv.x < 0.33 ? texture(t[0], uv) : uv.x < 0.66 ? texture(t[1], uv) : texture(t[2], uv);
  o = c * (uv.y < 0.5 ? u[0].v : u[1].v);
}
