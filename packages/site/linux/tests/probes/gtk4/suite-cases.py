import json, re, sys, os
# cases for mksites: one a test of gdk/gtk/css
src='/tmp/gtk4/src/gtk-4.16.12/testsuite'
def env(suite, extra=()):
    return ['ENV:G_TEST_SRCDIR=/orivon/app/ts/'+suite, 'ENV:G_TEST_BUILDDIR=/tmp', 'ENV:GTK_A11Y=test', 'ENV:GSK_RENDERER=cairo',
            'ENV:GSETTINGS_BACKEND=memory', 'ENV:G_ENABLE_DIAGNOSTIC=0'] + list(extra)
for suite in ('gdk','gtk','css'):
    d = open(f'/tmp/gtk4/suites/{suite}/dispatch.c').read()
    cases = {}
    for n in re.findall(r'\{ "([^"]+)", run_', d):
        key = n.replace('/', '_')
        if n == 'test-focus-chain':
            for ui, dirn in [(u, w) for u, w in [('basic','tab'),('basic','tab-backward'),('basic','left'),('basic','right'),('widget-factory','tab'),('widget-factory','tab-backward'),('widget-factory','left'),('widget-factory2','tab'),('widget-factory2','tab-backward')]]:
                cases[f'focus-{ui}-{dirn}'] = [n, f'/orivon/app/ts/gtk/focus-chain/{ui}.ui', f'/orivon/app/ts/gtk/focus-chain/{ui}.{dirn}'] + env('gtk')
            continue
        args = [n, '--tap', '-k']
        cases[key] = args + env(suite + ('/' + n.split('/')[0] if '/' in n else ''), ['ENV:GDK_DEBUG=default-settings'] if suite == 'css' else [])
    for k in cases:
        if 'parser' in k: cases[k] = [a for a in cases[k] if a != 'ENV:G_ENABLE_DIAGNOSTIC=0']
    json.dump(cases, open(f'/tmp/gtk4/suites/{suite}/cases.json', 'w'))
    json.dump({k: [{"type": "ended", "limit": 90000}] for k in cases}, open(f'/tmp/gtk4/suites/{suite}/steps.json', 'w'))
    print(suite, len(cases))
