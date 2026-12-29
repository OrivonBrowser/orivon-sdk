#version 450
layout(set = 0, binding = 0) uniform A { vec4 tint; } a[2];
layout(set = 0, binding = 1) readonly buffer B { vec4 add; } b;
layout(set = 0, binding = 2) uniform D { vec4 dyn; } d;
layout(location = 0) in vec4 c;
layout(location = 0) out vec4 o;
void main() { o = c * a[0].tint + a[1].tint * 0.25 + b.add * 0.25 + d.dyn * 0.25; }
