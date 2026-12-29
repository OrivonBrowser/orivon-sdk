#version 450
// Reads through one block and writes through another, in one draw.
layout(set = 0, binding = 0, std430) readonly buffer A { uint a[]; };
layout(set = 0, binding = 1, std430) buffer B { uint b[]; };
layout(location = 0) out vec4 o;
void main() { b[64 + int(gl_FragCoord.x)] = 7u; o = vec4(a[0], a[1], a[2], 255) / 255.0; }
