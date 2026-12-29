#version 450
// The layer of an array is the nearest one; the block is 20 bytes long, which is no multiple of 16.
layout(set = 0, binding = 0) uniform sampler2DArray t;
layout(set = 0, binding = 1) uniform U { vec4 tint; float layer; } u;
layout(location = 0) in vec2 uv;
layout(location = 0) out vec4 o;
void main() {
  o = texture(t, vec3(uv, uv.x < 0.5 ? u.layer : u.layer + 1.0)) * u.tint;
}
