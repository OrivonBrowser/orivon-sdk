#!/usr/bin/env python3
"""content.py <built folder>: what each archive must hold, by name; prints ok or not ok with the claim id.
Links are followed through every archive together, as the sets are unpacked into one prefix."""
import io, os, posixpath, sys, tarfile

folder = sys.argv[1]
sets, links, data = {}, {}, {}
for name in sorted(os.listdir(folder)):
    if not name.endswith('.tar.xz') or name.startswith('orivon-wasix'): continue
    key = name.removeprefix('orivon-linux-libs-').removeprefix('orivon-linux-').removesuffix('.tar.xz').removesuffix('-fork')
    tar = tarfile.open(os.path.join(folder, name))
    sets[key] = {m.name.removeprefix('./'): m for m in tar}
    links.update({n: m.linkname for n, m in sets[key].items() if m.issym()})
    data[key] = tar

def read(key, path):
    m = sets.get(key, {}).get(path)
    return b'' if m is None else data[key].extractfile(m).read()

def say(claim, good, seen=''):
    print(('ok ' if good else 'not ok ') + claim + ('' if good else ' ' + seen))

def has(claim, key, *paths, holds=()):
    if key not in sets: print(f'not ok {claim} no {key} archive'); return
    missing = [p for p in paths if p not in sets[key]]
    missing += [f'{p}: {s.decode()}' for p, s in holds if s not in read(key, p)]
    say(claim, not missing, 'lacks ' + ', '.join(missing))

def licence(claim, key, word):
    found = [n for n in sets.get(key, {}) if n.startswith(f'licenses/{key}/') and word in n]
    say(claim, bool(found), f'no licence of {word} in {key}')

has('sdl2.net', 'sdl2', 'lib/libSDL2_net.a', 'include/SDL2/SDL_net.h', 'lib/pkgconfig/SDL2_net.pc')
licence('sdl2.net.licence', 'sdl2', 'sdl2-net')
has('sdl2.image', 'sdl2', 'lib/libSDL2_image.a', holds=[('lib/libSDL2_image.a', b'WebPDecodeRGBInto'), ('lib/libSDL2_image.a', b'TIFFClientOpen')])
has('alsa.seq', 'sdl2', 'lib/libasound.a', holds=[('lib/libasound.a', b'snd_seq_open')])
has('x11.ncursesw', 'x11', 'lib/libncursesw.a', 'lib/libncurses.a', 'include/curses.h')
has('x11.xbitmaps', 'x11', 'share/pkgconfig/xbitmaps.pc')
has('x11.motif', 'x11', 'lib/libMrm.a', 'lib/libXm.a')
has('glu.pc', 'libgl', 'lib/pkgconfig/glu.pc', holds=[('lib/pkgconfig/glu.pc', b'-lc++')])
for gtk in ('gtk3', 'gtk4'):
    has(f'{gtk}.svg', gtk, 'lib/librsvg-2.a', 'lib/libpixbufloader-svg.a', 'lib/pkgconfig/pixbufloader-svg.pc', 'share/licenses/librsvg/crates.txt')
    licence(f'{gtk}.svg.licence', gtk, 'librsvg')
has('x11.appdefaults', 'x11', 'lib/pkgconfig/xt.pc', holds=[('lib/pkgconfig/xt.pc', b'appdefaultdir=/orivon/app/share/X11/app-defaults')])
has('gtk3.print', 'gtk3', 'lib/libgtk-3.a', holds=[('lib/libgtk-3.a', b'gtk_print_backend_file')])
foreign = sorted(n for n, m in sets.get('x11', {}).items() if not m.isdir() and n.endswith(('.pc', '.cmake')) and ('sdl' in n.lower() or n.endswith(('/alsa.pc', '/libpulse.pc', '/libpulse-simple.pc', '/sndfile.pc'))))
say('x11.own', 'x11' in sets and not foreign, 'holds files of the sdl sets: ' + ', '.join(foreign[:6]) if foreign else 'no x11 archive')
everything = set().union(*sets.values()) if sets else set()
dirs = {posixpath.dirname(n) for n in everything}
dead = [f'{n} -> {t}' for n, t in links.items() if not t.startswith('/') and (p := posixpath.normpath(posixpath.join(posixpath.dirname(n), t))) not in everything and p not in dirs]
say('links', not dead, 'dead: ' + ', '.join(dead[:8]))
