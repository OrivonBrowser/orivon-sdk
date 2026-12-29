#version 450
layout(input_attachment_index = 0, set = 0, binding = 0) uniform subpassInput from;
layout(location = 0) in vec2 uv;
layout(location = 0) out vec4 o;
void main() { vec4 c = subpassLoad(from); o = vec4(c.g, c.b, c.r, 1.0); }
