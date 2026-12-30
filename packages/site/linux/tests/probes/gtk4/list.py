#!/usr/bin/env python3
"""Lists what GTK 4 promises, from the GTK source tree: id, part, what it must do, probe.
   list.py <gtk source> [meson intro-tests.json]   -> tab separated lines on stdout"""
import json, re, sys, pathlib

src = pathlib.Path(sys.argv[1])
rows = []
def row(i, part, must, probe): rows.append((i, part, must, probe))

demos = src / 'demos/gtk-demo'
names = []
for line in (demos / 'meson.build').read_text().split("demos = files([")[1].split("])")[0].split('\n'):
    m = re.search(r"'([\w]+)\.c'", line)
    if m: names.append(m.group(1))
names += ['pagesetup', 'paintable_svg']
for n in names:
    row('demo:' + n, 'gtk4-demo', 'opens, looks as under Weston, answers use', 'demos.sh ' + n)

ui = (src / 'demos/widget-factory/widget-factory.ui').read_text()
for p in ('page1', 'page2', 'page3'):
    row('wf:' + p, 'gtk4-widget-factory', 'page drawn as under Weston and its controls answer', 'wf.sh ' + p)

enums = (src / 'gsk/gskenums.h').read_text()
for t in re.findall(r'^\s*(GSK_\w+_NODE)\s*,', enums, re.M):
    if t != 'GSK_NOT_A_RENDER_NODE':
        row('node:' + t, 'GSK node', 'drawn the same by every renderer', 'compare.sh')

for r in ('cairo', 'gl', 'ngl', 'vulkan', 'broadway', 'help'):
    row('renderer:' + r, 'GSK_RENDERER', 'selects or refuses as on Linux', 'renderers.sh')

meson = (src / 'testsuite/gsk/meson.build').read_text()
tests = re.findall(r"^  '([\w-]+)',", meson.split('compare_render_tests = [')[1].split('\n]')[0], re.M)
for r in ('gl', 'ngl', 'vulkan', 'cairo'):
    for t in tests:
        if '-no' + r not in t:
            row('cmp:%s:%s' % (r, t), 'GSK compare', '8 variants match the reference png', 'compare.sh ' + r)

if len(sys.argv) > 2:
    for t in json.load(open(sys.argv[2])):
        suites = [s.split(':')[-1] for s in t['suite']]
        area = t['cmd'][0]
        for d in ('testsuite/gtk/', 'testsuite/gdk/', 'testsuite/css/', 'testsuite/reftests/'):
            if d in area:
                k = d.split('/')[1]
                row('suite:%s:%s' % (k, t['name'].replace(' ', '_')), 'testsuite ' + k, 'passes as on Linux', 'suite.sh ' + k)

for i, must in [
    ('ime', 'input method composes into GtkText'), ('deadkeys', 'dead keys compose'), ('keybindings', 'GTK key bindings (Ctrl+A, Ctrl+Left, F10...)'),
    ('gestures', 'click, long press, drag, swipe gestures'), ('kinetic', 'scrolling with kinetics'), ('dnd-window', 'drag and drop inside a window'),
    ('dnd-between', 'drag and drop between windows'), ('dnd-computer', 'file dropped from the computer'), ('clip-text', 'clipboard text both ways'),
    ('clip-image', 'clipboard images both ways'), ('filedialog', 'GtkFileDialog open and save'), ('colordialog', 'GtkColorDialog'),
    ('fontdialog', 'GtkFontDialog'), ('urilauncher', 'GtkUriLauncher opens or says why not'), ('notification', 'GNotification'),
    ('video', 'GtkVideo without GStreamer says so'), ('glarea', 'GtkGLArea draws'), ('popover-edges', 'popovers at the window edges stay visible'),
    ('zoom', 'fractional scale at browser zoom 125%'), ('darkmode', 'dark mode switched while running'), ('hidpi-icons', 'icons sharp at scale 2'),
    ('inspector', 'Ctrl+Shift+D opens the inspector'), ('list50k', '50,000 rows in a list view scroll'), ('decorations', 'window decorations: min, max, close, move, resize'),
]:
    row('input:' + i, 'input and platform', must, 'input.sh ' + i)
for i, must in [('firstwindow', 'first window time measured'), ('cpu-rest', 'CPU at rest measured'), ('cpu-anim', 'spinner and animation do not stall')]:
    row('perf:' + i, 'speed', must, 'perf.sh')
for i, must in [('libadwaita', 'the libadwaita recipe builds against the set and a program draws'), ('gtksourceview5', 'the gtksourceview5 recipe builds against the set and a program draws')]:
    row('lib:' + i, 'library recipes', must, 'libs.sh ' + i)

for r in rows: print('\t'.join(r))
