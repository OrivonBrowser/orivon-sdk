#version 450
// An image declared as rgba32ui, which the view bound to it may not be.
layout(location = 0) out vec4 o;
layout(set = 0, binding = 0, rgba32ui) uniform readonly uimage2D i;
void main() { o = vec4(imageLoad(i, ivec2(gl_FragCoord.xy))) / 255; }
