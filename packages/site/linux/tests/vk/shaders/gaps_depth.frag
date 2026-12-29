#version 450
// One colour, and a depth of its own: written although the pass may have no depth to take it.
layout(push_constant) uniform P { layout(offset = 32) vec4 color; } p;
layout(location = 0) out vec4 o;
void main() { o = p.color; gl_FragDepth = 0.25; }
