// A shader of no code. Linux (lavapipe) hands one back and goes on; in a tab the graphics connection ends, and every
// later GPU call of the program fails.
#include <SDL3/SDL.h>
#include <stdio.h>
int main(void) {
  setvbuf(stdout, NULL, _IOLBF, 0);
  SDL_Init(SDL_INIT_VIDEO);
  SDL_GPUDevice *d = SDL_CreateGPUDevice(SDL_GPU_SHADERFORMAT_SPIRV, false, NULL);
  SDL_GPUShaderCreateInfo none = { .format = SDL_GPU_SHADERFORMAT_SPIRV };
  printf("shader %s\n", SDL_CreateGPUShader(d, &none) ? "made" : SDL_GetError());
  SDL_GPUSamplerCreateInfo sampler = { 0 };
  printf("sampler after %s\n", SDL_CreateGPUSampler(d, &sampler) ? "made" : SDL_GetError());
  return 0;
}
