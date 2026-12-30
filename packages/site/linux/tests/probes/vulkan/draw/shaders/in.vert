#version 450
layout(location = 0) in vec4 pos;
layout(location = 1) in vec4 col;
layout(location = 2) in vec2 shift;
layout(location = 0) out vec4 c;
void main() {
  gl_Position = vec4(pos.xy * 0.3 + shift + vec2(gl_InstanceIndex) * 0.11, 0.5, 1);
  c = col;
}
