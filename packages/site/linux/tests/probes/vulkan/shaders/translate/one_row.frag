#version 450
// 1D images, plain, arrayed and depth: WGSL has no 1D array or 1D depth texture.
layout(set=0,binding=0) uniform sampler1D t; layout(set=0,binding=1) uniform sampler1DArray a; layout(set=0,binding=2) uniform sampler1DShadow s; layout(set=0,binding=3) uniform sampler1DArrayShadow sa; layout(set=0,binding=4) uniform isampler1D it;
layout(location=0) in float x; layout(location=0) out vec4 o;
vec4 through(sampler1D p){ return texture(p,x); }
void main(){
 o = through(t) + texture(t,x,0.5) + textureLod(t,x,1.0) + textureGrad(t,x,0.1,0.2) + textureProj(t,vec2(x,2)) + textureProj(t,vec4(x,0,0,2)) + textureOffset(t,x,1) + texelFetch(t,3,0) + texelFetchOffset(t,3,0,1);
 o += texture(a,vec2(x,1)) + texelFetch(a,ivec2(1,1),0) + textureLod(a,vec2(x,1),0) + textureGrad(a,vec2(x,1),0.1,0.1) + textureOffset(a,vec2(x,1),1);
 o += texture(s,vec3(x,0,0.5)) + texture(sa,vec3(x,1,0.5)) + textureProj(s,vec4(x,0,0.5,2));
 o += vec4(textureSize(t,0)) + vec4(textureSize(a,0),0,0) + vec4(textureQueryLevels(t)) + vec4(textureProj(it,vec2(1,2),0.5));
}
