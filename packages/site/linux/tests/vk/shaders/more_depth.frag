#version 450
layout(set = 0, binding = 0) uniform sampler2D t;
layout(location = 0) in vec2 uv;
layout(location = 0) out vec4 o;
void main() { float d = texture(t, uv).r; o = vec4(d, d * d, 1.0 - d, 1.0); }
