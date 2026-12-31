#version 450
// Writes a block that the buffer bound to it holds only the first 66 words of.
layout(set = 0, binding = 0, std430) buffer B { uint b[128]; };
layout(location = 0) out vec4 o;
void main() { b[64 + int(gl_FragCoord.x)] = 7u; o = vec4(0, 1, 0, 1); }
