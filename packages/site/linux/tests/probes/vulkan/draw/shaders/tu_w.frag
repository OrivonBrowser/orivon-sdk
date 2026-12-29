#version 450
// Writes past the words the others read.
layout(set = 0, binding = 1, std430) buffer B { uint b[]; };
layout(location = 0) out vec4 o;
void main() { b[64 + int(gl_FragCoord.x)] = 7u; o = vec4(0, 1, 0, 1); }
