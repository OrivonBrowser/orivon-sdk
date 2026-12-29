#version 450
// Reads through a block that does not say readonly, and writes nothing.
layout(set = 0, binding = 1, std430) buffer B { uint b[]; };
layout(location = 0) out vec4 o;
void main() { o = vec4(b[0], b[1], b[2], 255) / 255.0; }
