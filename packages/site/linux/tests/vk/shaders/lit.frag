#version 450
layout(set = 0, binding = 1) uniform sampler2D tex;
layout(constant_id = 3) const float gain = 0.5;
layout(constant_id = 4) const bool invert = false;
layout(location = 0) in vec2 vuv;
layout(location = 1) in vec4 vtint;
layout(location = 0) out vec4 color;
vec4 look(sampler2D s, vec2 at) { return texture(s, at); }
void main() {
  vec4 c = look(tex, vuv) * vtint * gain;
  color = invert ? vec4(1.0) - c : vec4(c.rgb, 1.0);
}
