#version 450
layout(set = 0, binding = 0) uniform samplerBuffer t;
layout(location = 0) in vec2 uv;
layout(location = 0) out vec4 o;
void main() { o = texelFetch(t, int(uv.x * 8.0) + 8 * int(uv.y * 8.0)); }
