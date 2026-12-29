#version 450
layout(set = 0, binding = 0) uniform U { mat4 mvp; vec4 tint; } u;
layout(push_constant) uniform P { vec4 offset; float scale; } p;
layout(location = 0) in vec3 position;
layout(location = 1) in vec2 uv;
layout(location = 0) out vec2 vuv;
layout(location = 1) out vec4 vtint;
void main() {
  gl_Position = u.mvp * vec4(position * p.scale + p.offset.xyz, 1.0);
  vuv = uv;
  vtint = u.tint;
}
