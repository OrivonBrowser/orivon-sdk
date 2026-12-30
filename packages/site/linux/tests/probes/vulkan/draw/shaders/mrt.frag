#version 450
layout(location = 0) in vec4 c;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
layout(location = 2) out vec4 o2;
layout(location = 3) out vec4 o3;
void main() { o0 = c; o1 = c.bgra; o2 = vec4(1) - c; o3 = c * 0.5; }
