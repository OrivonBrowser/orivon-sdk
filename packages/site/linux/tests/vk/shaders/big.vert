#version 450
layout(location = 0) in vec2 at;
layout(location = 1) in vec3 color;
layout(location = 0) out vec3 c;
void main() { gl_Position = vec4(at, 0.0, 1.0); c = color; }
