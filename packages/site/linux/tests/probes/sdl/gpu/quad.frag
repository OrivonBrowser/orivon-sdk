#version 450
#extension GL_EXT_samplerless_texture_functions : require
layout(set=2,binding=0) uniform sampler2D ftex;
layout(set=2,binding=1) uniform texture2D fimg;
layout(set=2,binding=2) readonly buffer FB { vec4 fbuf[]; };
layout(set=3,binding=0) uniform FU { vec4 tint; };
layout(location=0) in vec4 vcol;
layout(location=0) out vec4 o;
void main() { o = vec4(vcol.rgb * tint.rgb * texelFetch(ftex, ivec2(0), 0).rgb * texelFetch(fimg, ivec2(0), 0).rgb + fbuf[0].rgb, 1.0); }
