// Two players: every gamepad SDL finds is opened and each press is said with the player it came from. Built with SDL 2 and run by
// `node tests/run/open.mjs pads.wasm --script tests/sdl/pads.json`; it ends once both pads are taken away.
#include <SDL.h>
#include <stdio.h>
int main (int argc, char **argv)
{
  setvbuf (stdout, 0, _IOLBF, 0);
  if (SDL_Init (SDL_INIT_GAMECONTROLLER) < 0) { printf ("init: %s\n", SDL_GetError ()); return 1; }
  printf ("ready\n");
  SDL_JoystickID players[4];
  int count = 0, gone = 0;
  Uint32 end = SDL_GetTicks () + 30000;
  while (gone < 2 && SDL_GetTicks () < end) {
    SDL_Event e;
    if (!SDL_WaitEventTimeout (&e, 100)) continue;
    if (e.type == SDL_CONTROLLERDEVICEADDED && count < 4) {
      SDL_GameController *pad = SDL_GameControllerOpen (e.cdevice.which);
      players[count++] = SDL_JoystickInstanceID (SDL_GameControllerGetJoystick (pad));
      printf ("player %d joined\n", count);
    } else if (e.type == SDL_CONTROLLERBUTTONDOWN) {
      for (int i = 0; i < count; i++)
        if (players[i] == e.cbutton.which) printf ("player %d: %s\n", i + 1, SDL_GameControllerGetStringForButton (e.cbutton.button));
    } else if (e.type == SDL_CONTROLLERDEVICEREMOVED) {
      printf ("left\n");
      gone++;
    }
  }
  SDL_Quit ();
  return gone == 2 ? 0 : 1;
}
