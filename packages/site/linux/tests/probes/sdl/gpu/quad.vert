#version 450
#extension GL_EXT_samplerless_texture_functions : require
layout(location=0) in vec2 pos;
layout(set=0,binding=0) uniform sampler2D vtex;
layout(set=0,binding=1) uniform texture2D vimg;
layout(set=0,binding=2) readonly buffer VB { vec4 vbuf[]; };
layout(set=1,binding=0) uniform VU { vec4 shift; };
layout(location=0) out vec4 vcol;
void main() {
  vcol = vec4(texelFetch(vtex, ivec2(0), 0).r, texelFetch(vimg, ivec2(0), 0).g, vbuf[0].b, 1.0);
  gl_Position = vec4(pos + shift.xy, 0.0, 1.0);
}
