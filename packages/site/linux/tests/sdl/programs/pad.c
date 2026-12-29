// What SDL finds of the person's gamepads, with no patch. Built with SDL 2 and run by
// `node tests/run/open.mjs pad.wasm --script tests/sdl/pad.json`; it ends once the pad is taken away.
#include <SDL.h>
#include <stdio.h>
int main (int argc, char **argv)
{
  setvbuf (stdout, 0, _IOLBF, 0);
  if (SDL_Init (SDL_INIT_GAMECONTROLLER | SDL_INIT_HAPTIC) < 0) { printf ("init: %s\n", SDL_GetError ()); return 1; }
  printf ("joysticks at start: %d\n", SDL_NumJoysticks ());
  SDL_GameController *pad = 0;
  Uint32 end = SDL_GetTicks () + 20000;
  int done = 0;
  while (!done && SDL_GetTicks () < end) {
    SDL_Event e;
    if (!SDL_WaitEventTimeout (&e, 100)) continue;
    if (e.type == SDL_CONTROLLERDEVICEADDED) {
      pad = SDL_GameControllerOpen (e.cdevice.which);
      printf ("added: %s, %04x:%04x, rumble %d\n", SDL_GameControllerName (pad), SDL_GameControllerGetVendor (pad),
              SDL_GameControllerGetProduct (pad), SDL_GameControllerHasRumble (pad));
    } else if (e.type == SDL_CONTROLLERBUTTONDOWN) {
      const char *name = SDL_GameControllerGetStringForButton (e.cbutton.button);
      printf ("down %s\n", name);
      if (e.cbutton.button == SDL_CONTROLLER_BUTTON_A) printf ("rumble: %d\n", SDL_GameControllerRumble (pad, 0xc000, 0x4000, 300));
    } else if (e.type == SDL_CONTROLLERBUTTONUP) {
      printf ("up %s\n", SDL_GameControllerGetStringForButton (e.cbutton.button));
    } else if (e.type == SDL_CONTROLLERAXISMOTION && (e.caxis.value > 20000 || e.caxis.value < -20000)) {
      static int said[8];
      if (!said[e.caxis.axis]++) printf ("axis %s %s\n", SDL_GameControllerGetStringForAxis (e.caxis.axis), e.caxis.value > 0 ? "+" : "-");
    } else if (e.type == SDL_CONTROLLERDEVICEREMOVED) {
      printf ("removed\n");
      done = 1;
    }
  }
  SDL_Quit ();
  return done ? 0 : 1;
}
