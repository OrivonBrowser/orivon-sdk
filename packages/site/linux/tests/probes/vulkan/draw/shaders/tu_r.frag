#version 450
// Reads through a block said to be readonly.
layout(set = 0, binding = 0, std430) readonly buffer A { uint a[]; };
layout(location = 0) out vec4 o;
void main() { o = vec4(a[0], a[1], a[2], 255) / 255.0; }
