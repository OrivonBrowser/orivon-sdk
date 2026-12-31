#version 450
layout(location = 0, component = 0) in vec2 a;
layout(location = 0, component = 3) in float c;
layout(location = 1, component = 1) in vec3 d[2];
layout(location = 1, component = 0) in float e[2];
layout(location = 3, component = 1) flat in uint f;
layout(location = 0, component = 0) out vec2 x;
layout(location = 0, component = 2) out vec2 y;
void main() {
  if (gl_FragCoord.x < 16) { x = a; y = vec2(c, float(f) / 255); }
  else { x = d[0].xy + e[0]; y = vec2(d[1].z, e[1]); }
}
