#!/usr/bin/env python3
"""judge.py <layout> [variant]: what Linux (libxkbcommon, xkeyboard-config and the Compose table of en_US.UTF-8) types for
every printing key, plain, with Shift, AltGr and both; a dead key is followed by the space bar. JSON on stdout."""
import ctypes as c, json, sys

x = c.CDLL('libxkbcommon.so.0')
x.xkb_context_new.restype = x.xkb_keymap_new_from_names.restype = x.xkb_state_new.restype = c.c_void_p
x.xkb_compose_table_new_from_locale.restype = x.xkb_compose_state_new.restype = c.c_void_p


class Names(c.Structure):
    _fields_ = [(n, c.c_char_p) for n in ('rules', 'model', 'layout', 'variant', 'options')]


ctx = c.c_void_p(x.xkb_context_new(0))
names = Names(b'evdev', b'pc105', sys.argv[1].encode(), (sys.argv[2] if len(sys.argv) > 2 else '').encode(), b'')
if sys.argv[1] == 'jp':
    names.model = b'jp106'
keymap = c.c_void_p(x.xkb_keymap_new_from_names(ctx, c.byref(names), 0))
table = c.c_void_p(x.xkb_compose_table_new_from_locale(ctx, b'en_US.UTF-8', 0))

PRINTING = [*range(2, 14), *range(16, 28), *range(30, 42), *range(43, 54), 57, 86, 89, 124]
SHIFT, ALTGR = 42, 100


def press(state, compose, code):
    """The text one press of `code` gives."""
    sym = x.xkb_state_key_get_one_sym(state, code + 8)
    buf = c.create_string_buffer(64)
    x.xkb_compose_state_feed(compose, sym)
    status = x.xkb_compose_state_get_status(compose)
    if status == 1:  # composing
        return ''
    if status == 2:  # composed
        x.xkb_compose_state_get_utf8(compose, buf, 64)
        x.xkb_compose_state_reset(compose)
        return buf.value.decode()
    if status == 3:
        x.xkb_compose_state_reset(compose)
        return ''
    x.xkb_state_key_get_utf8(state, code + 8, buf, 64)
    return buf.value.decode()


probe = c.c_void_p(x.xkb_state_new(keymap))
third = c.create_string_buffer(64)
x.xkb_keysym_get_name(x.xkb_state_key_get_one_sym(probe, ALTGR + 8), third, 64)
# On a layout with no third level the right Alt is Alt, and its combinations are the browser's and not text.
LEVELS = ([], [SHIFT], [ALTGR], [SHIFT, ALTGR]) if third.value == b'ISO_Level3_Shift' else ([], [SHIFT])

out = []
for code in PRINTING:
    for level, mods in enumerate(LEVELS):
        state = c.c_void_p(x.xkb_state_new(keymap))
        compose = c.c_void_p(x.xkb_compose_state_new(table, 0))
        for m in mods:
            x.xkb_state_update_key(state, m + 8, 1)
        name = c.create_string_buffer(64)
        x.xkb_keysym_get_name(x.xkb_state_key_get_one_sym(state, code + 8), name, 64)
        text = press(state, compose, code)
        dead = name.value.startswith(b'dead_')
        if dead:
            for m in mods:
                x.xkb_state_update_key(state, m + 8, 0)
            text += press(state, compose, 57)
        out.append({'code': code, 'level': level, 'sym': name.value.decode(), 'dead': dead, 'text': text})
json.dump(out, sys.stdout)
