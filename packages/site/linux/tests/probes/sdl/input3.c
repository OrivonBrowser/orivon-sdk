/* SDL 3 input as the program sees it: every event printed, driven by input.steps.json. */
#include <SDL3/SDL.h>
#include <SDL3/SDL_main.h>
#include <stdio.h>
#define OUT(...) do { printf(__VA_ARGS__); printf("\n"); fflush(stdout); } while (0)
int main(int argc, char **argv) {
  if (!SDL_Init(SDL_INIT_VIDEO | SDL_INIT_GAMEPAD)) return 1;
  SDL_Window *w = SDL_CreateWindow("input", 320, 240, SDL_WINDOW_RESIZABLE);
  SDL_Renderer *r = SDL_CreateRenderer(w, NULL);
  SDL_StartTextInput(w);
  OUT("ready");
  Uint64 end = SDL_GetTicks() + 110000; SDL_Event e;
  while (SDL_GetTicks() < end) {
    while (SDL_PollEvent(&e)) switch (e.type) {
      case SDL_EVENT_KEY_DOWN: case SDL_EVENT_KEY_UP:
        OUT("key %s sc=%d name=%s mod=%x repeat=%d", e.key.down ? "down" : "up", e.key.scancode, SDL_GetKeyName(e.key.key), e.key.mod & ~(SDL_KMOD_NUM | SDL_KMOD_CAPS), e.key.repeat);
        if (e.key.down && e.key.key == SDLK_F2) { SDL_SetClipboardText("from the program \xc3\xa9"); OUT("copied out"); }
        if (e.key.down && e.key.key == SDLK_F3) { char *t = SDL_GetClipboardText(); OUT("clipboard [%s]", t); SDL_free(t); }
        if (e.key.down && e.key.key == SDLK_F4) OUT("relative %d", SDL_SetWindowRelativeMouseMode(w, !SDL_GetWindowRelativeMouseMode(w)));
        if (e.key.down && e.key.key == SDLK_F6) OUT("fullscreen %d", SDL_SetWindowFullscreen(w, !(SDL_GetWindowFlags(w) & SDL_WINDOW_FULLSCREEN)));
        if (e.key.down && e.key.key == SDLK_F9) end = 0;
        break;
      case SDL_EVENT_TEXT_INPUT: OUT("text [%s]", e.text.text); break;
      case SDL_EVENT_MOUSE_MOTION: OUT("motion %.0f,%.0f rel %.0f,%.0f state=%x", e.motion.x, e.motion.y, e.motion.xrel, e.motion.yrel, e.motion.state); break;
      case SDL_EVENT_MOUSE_BUTTON_DOWN: case SDL_EVENT_MOUSE_BUTTON_UP: OUT("button %s %d clicks=%d at %.0f,%.0f", e.button.down ? "down" : "up", e.button.button, e.button.clicks, e.button.x, e.button.y); break;
      case SDL_EVENT_MOUSE_WHEEL: OUT("wheel %.2f,%.2f int %d,%d dir=%d", e.wheel.x, e.wheel.y, e.wheel.integer_x, e.wheel.integer_y, e.wheel.direction); break;
      case SDL_EVENT_WINDOW_RESIZED: OUT("resized %d,%d", e.window.data1, e.window.data2); break;
      case SDL_EVENT_WINDOW_PIXEL_SIZE_CHANGED: OUT("pixels %d,%d", e.window.data1, e.window.data2); break;
      case SDL_EVENT_WINDOW_FOCUS_GAINED: OUT("focus gained"); break;
      case SDL_EVENT_WINDOW_FOCUS_LOST: OUT("focus lost"); break;
      case SDL_EVENT_WINDOW_HIDDEN: OUT("win hidden"); break;
      case SDL_EVENT_WINDOW_OCCLUDED: OUT("occluded"); break;
      case SDL_EVENT_WINDOW_EXPOSED: break;
      case SDL_EVENT_WINDOW_MOUSE_ENTER: OUT("mouse enter"); break;
      case SDL_EVENT_WINDOW_MOUSE_LEAVE: OUT("mouse leave"); break;
      case SDL_EVENT_CLIPBOARD_UPDATE: OUT("clipboard update"); break;
      case SDL_EVENT_DROP_FILE: { SDL_IOStream *io = SDL_IOFromFile(e.drop.data, "rb"); OUT("drop file %s bytes=%d", e.drop.data, io ? (int)SDL_GetIOSize(io) : -1); if (io) SDL_CloseIO(io); break; }
      case SDL_EVENT_DROP_TEXT: OUT("drop text [%s]", e.drop.data); break;
      case SDL_EVENT_DROP_COMPLETE: OUT("drop complete"); break;
      case SDL_EVENT_GAMEPAD_ADDED: { SDL_Gamepad *g = SDL_OpenGamepad(e.gdevice.which); OUT("pad added %s", g ? SDL_GetGamepadName(g) : SDL_GetError()); break; }
      case SDL_EVENT_GAMEPAD_REMOVED: OUT("pad removed"); break;
      case SDL_EVENT_GAMEPAD_BUTTON_DOWN: OUT("pad down %s", SDL_GetGamepadStringForButton((SDL_GamepadButton)e.gbutton.button)); { SDL_Gamepad *g = SDL_GetGamepadFromID(e.gbutton.which); OUT("rumble %d", SDL_RumbleGamepad(g, 0xffff, 0x8000, 100)); } break;
      case SDL_EVENT_GAMEPAD_BUTTON_UP: OUT("pad up %s", SDL_GetGamepadStringForButton((SDL_GamepadButton)e.gbutton.button)); break;
      case SDL_EVENT_GAMEPAD_AXIS_MOTION: if (e.gaxis.value > 16000 || e.gaxis.value < -16000) OUT("pad axis %s %c", SDL_GetGamepadStringForAxis((SDL_GamepadAxis)e.gaxis.axis), e.gaxis.value < 0 ? '-' : '+'); break;
      case SDL_EVENT_QUIT: OUT("quit event"); end = 0; break;
      case SDL_EVENT_WINDOW_CLOSE_REQUESTED: OUT("close requested"); break;
    }
    SDL_SetRenderDrawColor(r, 40, 40, 90, 255); SDL_RenderClear(r); SDL_RenderDebugText(r, 8, 8, "input probe"); SDL_RenderPresent(r); SDL_Delay(10);
  }
  SDL_Quit(); OUT("bye"); return 0;
}
