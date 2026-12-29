#version 440
layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf { mat4 qt_Matrix; float qt_Opacity; vec4 tint; };
void main() { fragColor = vec4(tint.rgb * (qt_TexCoord0.x < 0.5 ? 1.0 : 0.5), 1.0) * qt_Opacity; }
