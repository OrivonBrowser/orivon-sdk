#version 450
// A sampler picked from an array by a value the shader works out, the image beside it: the sample of each is taken
// and the one named is kept.
layout(set = 0, binding = 0) uniform Which { int which; };
layout(set = 0, binding = 1) uniform texture2D image;
layout(set = 0, binding = 2) uniform sampler samplers[3];
layout(location = 0) in vec2 uv;
layout(location = 0) out vec4 colour;
void main() {
  colour = texture(sampler2D(image, samplers[which]), uv, 0.5);
}
