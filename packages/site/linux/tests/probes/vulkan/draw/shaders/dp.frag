#version 450
layout(set = 0, binding = 0) uniform sampler2D s;
layout(location = 0) in vec4 c;
layout(location = 0) out vec4 o;
void main() { o = vec4(c.r, texelFetch(s, ivec2(gl_FragCoord.xy), 0).r, c.b, 1); }
