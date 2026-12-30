#!/usr/bin/env python3
# gen.py <out folder> [split]: writes the probe shaders, compiles them with glslangValidator and writes cases.txt.
# Each check is one word of the output buffer, so a difference names its line. With `split <case>...`, those
# cases are written again with one check a case, to find the construct that a refusal comes from. OPT=-O in the
# environment runs spirv-opt over every shader.
import os, subprocess, sys, json
here = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, here)
from cases import COMPUTE, DRAW, HEAD
import cases2  # noqa: F401  adds to the two lists

out = sys.argv[1]
split = set(sys.argv[3:]) if len(sys.argv) > 2 and sys.argv[2] == 'split' else set()
os.makedirs(out, exist_ok=True)
lines, names = [], {}

def compile(path, src, stage, env='vulkan1.1'):
    with open(path, 'w') as f: f.write(src)
    r = subprocess.run(['glslangValidator', '-V', '--target-env', env, '-g0', '-S', stage, path, '-o', path + '.spv'], capture_output=True, text=True)
    if r.returncode: print('GLSL error', path, r.stdout[:600], file=sys.stderr)
    if r.returncode == 0 and os.environ.get('OPT'):  # OPT=-O or -Os: as an optimising compiler writes it
        subprocess.run(['spirv-opt', '--target-env=vulkan1.1', os.environ['OPT'], path + '.spv', '-o', path + '.spv'], check=True)
    return r.returncode == 0

for c in COMPUTE:
    checks = c['checks']
    groups = [(c['name'], checks)]
    if c['name'] in split: groups = [(f"{c['name']}.{i}", [k]) for i, k in enumerate(checks)]
    for name, group in groups:
        body = []
        for i, k in enumerate(group):
            body.append(f'  o[{i}] = {k};' if isinstance(k, str) else f'  {{ {k[0]} o[{i}] = {k[1]}; }}')
        size = c.get('size', 'layout(local_size_x = 4, local_size_y = 2) in;')
        src = HEAD + size + '\n' + c.get('decl', '') + '\nvoid main() {\n  if (gl_GlobalInvocationID != uvec3(0)) { ' + c.get('all', 'return;') + ' }\n' + c.get('pre', '') + '\n' + '\n'.join(body) + '\n}\n'
        if 'all' in c: src = HEAD + size + '\n' + c.get('decl', '') + '\nvoid main() {\n' + c['all'] + '\n' + '\n'.join(body) + '\n}\n'
        path = f'{out}/{name}.comp'
        if not compile(path, src, 'comp', c.get('env', 'vulkan1.1')): continue
        names[name] = [k if isinstance(k, str) else k[0] + ' => ' + k[1] for k in group]
        lines.append(f'comp {name} {name}.comp.spv ' + ' '.join(c.get('spec', [])))
for c in DRAW:
    name = c['name']
    if compile(f'{out}/{name}.vert', HEAD + c['vert'], 'vert') and compile(f'{out}/{name}.frag', HEAD + c['frag'], 'frag'):
        lines.append(f'{c.get("kind", "draw")} {name} {name}.vert.spv {name}.frag.spv ' + ' '.join(c.get('spec', [])))
if split:
    lines = [l for l in lines if l.split()[1].split('.')[0] in split]
open(f'{out}/cases.txt', 'w').write('\n'.join(lines) + '\n')
json.dump(names, open(f'{out}/names.json', 'w'))
print(len(lines), 'cases,', sum(len(v) for v in names.values()), 'checks')
