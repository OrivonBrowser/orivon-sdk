#include <stdio.h>
#include <SDL.h>
#include <SDL_vulkan.h>
int main(int c, char **v) {
  if (SDL_Init(SDL_INIT_VIDEO)) { printf("not ok sdl-vk init %s\n", SDL_GetError()); return 1; }
  if (SDL_Vulkan_LoadLibrary(NULL)) printf("not ok sdl-vk load %s\n", SDL_GetError());
  else printf("ok sdl-vk load %p\n", SDL_Vulkan_GetVkGetInstanceProcAddr());
  fflush(stdout); SDL_Delay(2000); return 0;
}
