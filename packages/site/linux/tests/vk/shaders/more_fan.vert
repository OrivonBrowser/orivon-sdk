#version 450
layout(location = 0) in vec2 at;
layout(location = 0) out vec2 uv;
void main() { uv = at; gl_Position = vec4(at, 0.5, 1.0); }
