#version 450
layout(set = 0, binding = 0) uniform sampler s;
layout(set = 0, binding = 1) uniform texture2D t[2];
layout(location = 0) in vec4 c;
layout(location = 0) out vec4 o;
void main() { o = texture(sampler2D(t[0], s), gl_FragCoord.xy / 16.0) * 0.5 + texture(sampler2D(t[1], s), gl_FragCoord.xy / 32.0) * 0.5 + c * 0.001; }
