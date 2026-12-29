#version 450
layout(push_constant) uniform P { layout(offset = 32) vec4 color; } p;
layout(location = 0) in vec2 uv;
layout(location = 0) out vec4 o;
void main() { o = p.color; }
