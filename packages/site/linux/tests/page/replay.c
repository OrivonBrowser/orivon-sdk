/* replay.c: what a program that reads a keymap with libxkbcommon makes of the page's key events. Lines on stdin:
   `K <bytes>` a keymap of that many bytes follows, `m <depressed> <latched> <locked> <group>`, `k <code> <down>`,
   `t <text>` text given to an input method. It prints the text typed. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <xkbcommon/xkbcommon.h>

int main(void)
{
  struct xkb_context *context = xkb_context_new(XKB_CONTEXT_NO_FLAGS);
  struct xkb_keymap *keymap = 0;
  struct xkb_state *state = 0;
  static char line[1 << 16], map[1 << 20];
  unsigned mods[4] = { 0 };
  while (fgets(line, sizeof line, stdin)) {
    size_t length;
    int code, down;
    if (sscanf(line, "K %zu", &length) == 1 && length < sizeof map) {
      if (fread(map, 1, length, stdin) != length) return 1;
      map[length] = 0;
      keymap = xkb_keymap_new_from_string(context, map, XKB_KEYMAP_FORMAT_TEXT_V1, 0);
      if (!keymap) return 1;
      state = xkb_state_new(keymap);
      xkb_state_update_mask(state, mods[0], mods[1], mods[2], 0, 0, mods[3]);
    } else if (sscanf(line, "m %u %u %u %u", mods, mods + 1, mods + 2, mods + 3) == 4 && state) {
      xkb_state_update_mask(state, mods[0], mods[1], mods[2], 0, 0, mods[3]);
    } else if (sscanf(line, "k %d %d", &code, &down) == 2 && state) {
      char text[16] = "";
      if (down) xkb_state_key_get_utf8(state, code + 8, text, sizeof text);
      /* Control characters are keys, not text. */
      if ((unsigned char) text[0] >= 32) fputs(text, stdout);
    } else if (!strncmp(line, "t ", 2)) {
      line[strcspn(line, "\n")] = 0;
      fputs(line + 2, stdout);
    }
  }
  return 0;
}
