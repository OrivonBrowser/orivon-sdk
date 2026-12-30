#!/usr/bin/env python3
"""wrapgen.py <2|3> <include dir> <out.c> <out.rsp>: a wrapper around every public function of one SDL that says on
stderr, the first time, that a program called it. Link <out.c> with -Wl,@<out.rsp>. Variadic and va_list ones are left out."""
import json, os, re, subprocess, sys, tempfile

ver, inc, out, rsp = sys.argv[1:5]
head = f'#include <SDL{ver}/SDL.h>\n#include <SDL{ver}/SDL_vulkan.h>\n'
with tempfile.TemporaryDirectory() as tmp:
    src = os.path.join(tmp, 't.c')
    open(src, 'w').write(head)
    ast = json.loads(subprocess.run(['clang', '-I', inc, '-I', os.path.join(inc, f'SDL{ver}'), '-Xclang',
                                     '-ast-dump=json', '-fsyntax-only', src], capture_output=True, check=True).stdout)

def declare(t, name):
    if '(*)' in t:
        return t.replace('(*)', f'(*{name})', 1)
    if '[' in t:
        at = t.index('[')
        return f'{t[:at]} {name}{t[at:]}'
    return f'{t} {name}'

code, wraps, left, seen = [head, '#include <string.h>\n#include <unistd.h>\n',
    'static void said(const char *line) { if (write(2, line, strlen(line)) < 0) return; }\n'], [], [], set()
for node in ast['inner']:
    name = node.get('name', '')
    if node.get('kind') != 'FunctionDecl' or not name.startswith('SDL_') or name in seen:
        continue
    if any(n.get('kind') == 'CompoundStmt' for n in node.get('inner', [])):
        continue
    seen.add(name)
    params = [p['type']['qualType'] for p in node.get('inner', []) if p.get('kind') == 'ParmVarDecl']
    if node.get('variadic') or any('va_list' in p for p in params) or name == 'SDL_main':
        left.append(name)
        continue
    ret = node['type']['qualType'].split('(')[0].strip()
    decl = ', '.join(declare(p, f'a{i}') for i, p in enumerate(params)) or 'void'
    args = ', '.join(f'a{i}' for i in range(len(params)))
    call = f'__real_{name}({args})'
    body = f'{call};' if ret == 'void' else f'return {call};'
    code.append(f'{ret} __real_{name}({decl});\n{ret} __wrap_{name}({decl}) {{ static char once; if (!once) {{ once = 1; said("\\nSDLFN {name}\\n"); }} {body} }}\n')
    wraps.append(f'--wrap={name}')
open(out, 'w').write(''.join(code))
open(rsp, 'w').write('\n'.join(wraps) + '\n')
print(len(wraps), 'wrapped, left out:', ' '.join(left))
