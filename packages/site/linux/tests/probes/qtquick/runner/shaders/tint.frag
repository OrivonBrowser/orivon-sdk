#version 440
layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    vec4 tint;
    float cut;
};
layout(binding = 1) uniform sampler2D source;
void main() {
    vec4 t = texture(source, qt_TexCoord0);
    fragColor = (qt_TexCoord0.x < cut ? tint : t) * qt_Opacity;
}
