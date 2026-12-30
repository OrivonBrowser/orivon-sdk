#version 450
layout(constant_id = 0) const float red = 0.1;
layout(constant_id = 1) const int shade = 1;
layout(constant_id = 2) const bool full = false;
layout(constant_id = 3) const uint places = 2u;
layout(location = 0) out vec4 o;
void main() {
  float a[places];
  for (uint i = 0u; i < places; i++) a[i] = red * float(i + 1u);
  o = vec4(a[places - 1u], float(shade) / 8.0, full ? 1.0 : 0.25, 1.0);
}
