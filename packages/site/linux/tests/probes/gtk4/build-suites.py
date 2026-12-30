#!/usr/bin/env python3
"""build-suites.py <gtk source> <native gtk build> <out> [suite...]: GTK's testsuite/{gtk,gdk,gsk,css} and the reftest
runner, built with the released kit and gtk4 set (PROBE_PREFIX: a copy of the set with libraries built from this tree). Each suite is one program (a link is slow): `suite.wasm <test> args`.
The environment name GTKSUITE keeps the test across a test's own subprocess. SDK must be set."""
import ast, os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

src, native, out = (os.path.abspath(p) for p in sys.argv[1:4])
want = sys.argv[4:] or ['gtk', 'gdk', 'gsk', 'css', 'reftests']
ts = os.path.join(src, 'testsuite')
env = dict(os.environ)
for line in subprocess.check_output(['node', env['SDK'], 'linux', 'env'], env={**env, 'ORIVON_BUILD': 'fork'}, text=True).splitlines():
    m = re.match(r"(?:export )?(\w+)=(.*)$", line)
    if m:
        env[m[1]] = os.path.expandvars(m[2].strip().strip('\'"')) if '$' not in m[2] else subprocess.check_output(['bash', '-c', 'printf %s ' + m[2]], env=env, text=True)

if env.get('PROBE_PREFIX'):
    p = env['PROBE_PREFIX']
    env['ORIVON_PKG_CONFIG_LIBDIR'] = env['ORIVON_PKG_CONFIG_LIBDIR'].replace(env['ORIVON_PREFIX'], p)
    env['ORIVON_PREFIX'] = p


def sh(cmd):
    return subprocess.run(cmd, shell=True, env=env, capture_output=True, text=True)


def names(path, var):
    """The tests of a meson list: name, extra sources."""
    text = open(path).read()
    block = re.search(r'^%s = \[(.*?)^\]' % var, text, re.S | re.M)[1]
    block = re.sub(r'#.*', '', block)
    got = []
    for entry in re.findall(r'\{(.*?)\}', block, re.S):
        name = re.search(r"'name':\s*'([\w-]+)'", entry)[1]
        extra = re.search(r"'sources':\s*\[(.*?)\]", entry, re.S)
        got.append((name, re.findall(r"'([^']+\.c)'", extra[1]) if extra else [], 'GTK_COMPILATION' if var == 'internal_tests' else ''))
    return got


def tests_of(suite):
    d = os.path.join(ts, suite)
    if suite == 'gtk':
        skip = {'displayclose'}
        t = [x for x in names(d + '/meson.build', 'tests') + names(d + '/meson.build', 'internal_tests') if x[0] not in skip]
        return t + [('test-focus-chain', ['../testutils.c'], '')]
    if suite == 'gdk':
        return [x for x in names(d + '/meson.build', 'tests') + names(d + '/meson.build', 'internal_tests')]
    if suite == 'css':
        t = [(n, [], 'GTK_COMPILATION' if n in ('transition', 'color', 'compute') else '') for n in ('api', 'data', 'transition', 'color', 'compute')]
        return t + [(f'{d_}/test-css-{d_}', ['../testutils.c'], '') for d_ in ('parser', 'nodes', 'style', 'change')]
    if suite == 'gsk':
        extra = {'normalize': ['../reftests/reftest-compare.c'], 'path': ['path-utils.c'], 'scaling': ['../gdk/gdktestutils.c'], 'offload': ['gskrendernodeattach.c']}
        private = ('boundingbox', 'curve', 'curve-special-cases', 'diff', 'half-float', 'misc', 'path-private', 'rounded-rect', 'transform', 'offload')
        public = ('normalize', 'shader', 'opaque', 'path', 'path-special-cases', 'scaling', 'node-parser')
        return [(n, extra.get(n, []), 'GTK_COMPILATION' if n in private else '') for n in private + public]
    return [('gtk-reftest', ['reftest-compare.c', 'reftest-module.c', 'reftest-snapshot.c'], '')]


def flags():
    base = sh('orivon-pkg-config --static --cflags gtk4 gtk4-unix-print').stdout.strip()
    return (base + ' -DGTK_DISABLE_DEPRECATION_WARNINGS -DGDK_DISABLE_DEPRECATION_WARNINGS -DHAVE_UNIX_PRINT_WIDGETS -Wno-deprecated-declarations'
            f' -D_GNU_SOURCE -DGETTEXT_PACKAGE=\\"gtk40\\" -I{native} -I{native}/testsuite/gtk -I{src} -I{src}/gtk -I{src}/gdk -I{src}/testsuite -I{native}/gtk -I{native}/gdk')


def build(suite):
    d, o = os.path.join(ts, suite), os.path.join(out, suite)
    os.makedirs(o, exist_ok=True)
    cflags, failed, jobs = flags(), {}, []
    for name, extra, comp in tests_of(suite):
        ident = re.sub(r'\W', '_', name)
        main_src = os.path.join(d, name + '.c')
        for i, s in enumerate(dict.fromkeys([main_src] + [os.path.normpath(os.path.join(d, x)) for x in extra])):
            jobs.append((name, ident, i, s, comp))

    def compile(job, renames=()):
        name, ident, i, s, comp = job
        obj = f'{o}/{ident}.{i}.o'
        d_ = ' '.join(f'-D{r}={r}__{ident}' for r in renames)
        use = re.sub(r'-I\S*/gtk-4\.0(?=\s)', '', cflags) + ' -DGTK_COMPILATION' if comp else cflags
        r = sh(f'orivon-cc -O1 {use} -I{os.path.dirname(s)} -Dmain=main__{ident} {d_} -c {s} -o {obj}')
        return job, obj, r

    with ThreadPoolExecutor(2) as pool:
        for job, obj, r in pool.map(compile, jobs):
            if r.returncode:
                failed.setdefault(job[0], r.stderr)
    good = [j for j in jobs if j[0] not in failed]
    # Names two tests both define: each gets its own.
    defs = {}
    for j in good:
        for line in sh(f'llvm-nm --defined-only --extern-only {o}/{j[1]}.{j[2]}.o').stdout.split('\n'):
            parts = line.split()
            if len(parts) == 3 and parts[1] in 'TDBR':
                defs.setdefault(parts[2], set()).add(j[1])
    clash = {s for s, who in defs.items() if len(who) > 1 and not s.startswith('main')}
    for j in good:
        mine = [s for s, who in defs.items() if s in clash and j[1] in who]
        if mine:
            compile(j, mine)
    tests = sorted({(j[0], j[1]) for j in good})
    with open(f'{o}/dispatch.c', 'w') as f:
        f.write('#include <stdio.h>\n#include <stdlib.h>\n#include <string.h>\n')
        for name, ident in tests:
            noargs = re.search(r'\bmain\s*\(\s*(void)?\s*\)', open(os.path.join(d, name + '.c')).read())
            f.write(f'int main__{ident} (%s);\nstatic int run_{ident} (int c, char **v) {{ %sreturn main__{ident} (%s); }}\n'
                    % (('void', '(void) c; (void) v; ', '') if noargs else ('int, char **', '', 'c, v')))
        f.write('static const struct { const char *name; int (*run) (int, char **); } all[] = {\n')
        f.writelines(f'  {{ "{n}", run_{i} }},\n' for n, i in tests)
        f.write('};\nint main (int argc, char **argv)\n{\n  const char *want = getenv ("GTKSUITE");\n'
                '  if (!want) {\n    if (argc < 2) return 2;\n    want = argv[1]; setenv ("GTKSUITE", want, 1);\n'
                '    argv[1] = argv[0]; argv++; argc--;\n  }\n'
                '  for (unsigned i = 0; i < sizeof all / sizeof *all; i++)\n    if (!strcmp (all[i].name, want)) return all[i].run (argc, argv);\n'
                '  fprintf (stderr, "no test %s\\n", want); return 2;\n}\n')
    objs = ' '.join(f'{o}/{j[1]}.{j[2]}.o' for j in good)
    r = sh(f'orivon-cc -O1 {o}/dispatch.c {objs} -o {o}/{suite}.wasm -Wl,--allow-multiple-definition $(orivon-pkg-config --static --libs gtk4 gtk4-unix-print) -lm')
    print(f'{suite}: {len(tests)} tests linked rc={r.returncode}; not compiled: {sorted(failed)}')
    for n, e in failed.items():
        print(' ', n, [x for x in e.split('\n') if 'error' in x][:2])
    if r.returncode:
        print('\n'.join(x for x in r.stderr.split('\n') if 'error' in x or 'undefined' in x or 'duplicate' in x)[:3000])


for s in want:
    build(s)
