#version 450
layout(input_attachment_index = 0, set = 0, binding = 0) uniform subpassInput before;
layout(location = 0) out vec4 o;
void main() { o = vec4(1.0 - subpassLoad(before).rgb, 1); }
