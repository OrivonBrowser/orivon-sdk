/* keys.c: what libxkbcommon makes of a keymap. `keys us` compiles the system's US layout, `keys -` the text on stdin.
   One line a key: evdev code, keysym plain, with Shift, with Control held (by pressing the key of it), with Num Lock on. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <xkbcommon/xkbcommon.h>

static void sym(struct xkb_state *state, int code)
{
  char name[64] = "";
  xkb_keysym_get_name(xkb_state_key_get_one_sym(state, code + 8), name, sizeof name);
  printf(" %s", name);
}

int main(int argc, char **argv)
{
  struct xkb_context *context = xkb_context_new(XKB_CONTEXT_NO_FLAGS);
  struct xkb_keymap *keymap;
  if (argc > 1 && !strcmp(argv[1], "us")) {
    struct xkb_rule_names names = { "evdev", "pc105", "us", "", "" };
    keymap = xkb_keymap_new_from_names(context, &names, 0);
  } else {
    static char text[1 << 20];
    size_t got = fread(text, 1, sizeof text - 1, stdin);
    text[got] = 0;
    keymap = xkb_keymap_new_from_string(context, text, XKB_KEYMAP_FORMAT_TEXT_V1, 0);
  }
  if (!keymap) return 1;
  for (int code = 1; code < 248; code++) {
    struct xkb_state *state = xkb_state_new(keymap);
    printf("%d", code);
    sym(state, code);
    xkb_state_update_key(state, 42 + 8, XKB_KEY_DOWN);
    sym(state, code);
    xkb_state_update_key(state, 42 + 8, XKB_KEY_UP);
    xkb_state_update_key(state, 29 + 8, XKB_KEY_DOWN);
    printf(" %d", xkb_state_mod_name_is_active(state, XKB_MOD_NAME_CTRL, XKB_STATE_MODS_EFFECTIVE));
    xkb_state_update_key(state, 29 + 8, XKB_KEY_UP);
    xkb_state_update_key(state, 69 + 8, XKB_KEY_DOWN);
    xkb_state_update_key(state, 69 + 8, XKB_KEY_UP);
    sym(state, code);
    printf("\n");
    xkb_state_unref(state);
  }
  printf("mods");
  for (int i = 0; i < 8; i++) printf(" %s", xkb_keymap_mod_get_name(keymap, i));
  printf("\n");
  return 0;
}
