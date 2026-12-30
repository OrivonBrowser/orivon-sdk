#version 450
layout(location = 0) in vec4 c;
layout(location = 0) out vec4 o;
void main() { o = c; if (gl_FragCoord.x > 16.0) discard; gl_FragDepth = gl_FragCoord.y / 32.0; }
