#version 450
layout(location = 0) in mat2 pair;
struct Two { vec4 first; vec4 second[1]; };
layout(location = 2) flat in Two parts;
layout(location = 0) out vec4 o;
void main() { o = vec4(pair[0], pair[1].x, 1.0) * 0.5 + parts.first * 0.25 + parts.second[0]; }
