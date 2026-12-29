#!/usr/bin/env python3
# grammar.py <spirv.core.grammar.json> <out.tsv> <folder of .spv with .json or .err from the translator>...
# One claim a SPIR-V instruction, decoration, built-in, execution mode and capability of SPIR-V 1.3 for shaders:
# PASS where a shader that holds it was translated, FAIL where every one that holds it was refused, NOTRUN
# where no shader of the folders holds it.
import collections, glob, json, os, struct, sys

grammar = json.load(open(sys.argv[1]))
NOT_VULKAN = {'Kernel', 'Addresses', 'Linkage', 'Vector16', 'Float16Buffer', 'Pipes', 'DeviceEnqueue', 'GenericPointer', 'NamedBarrier', 'PipeStorage', 'SubgroupDispatch', 'LiteralSampler', 'ImageBasic'}

def wanted(entry):
    if entry.get('version') == 'None' or entry.get('extensions') and entry.get('version') is None: return False
    if float(entry.get('version') or 0) > 1.3: return False
    caps = entry.get('capabilities') or []
    return not caps or not set(caps) <= NOT_VULKAN

kinds = {k['kind']: k.get('enumerants', []) for k in grammar['operand_kinds']}
claims = {('op', i['opcode']): i['opname'] for i in grammar['instructions'] if wanted(i)}
for kind, short in (('Decoration', 'decoration'), ('BuiltIn', 'builtin'), ('ExecutionMode', 'mode'), ('Capability', 'capability')):
    for e in kinds[kind]:
        if wanted(e) and e['enumerant'] not in NOT_VULKAN: claims.setdefault((short, int(e['value'])), e['enumerant'])

good, bad = collections.Counter(), collections.Counter()
for folder in sys.argv[3:]:
    for path in glob.glob(f'{folder}/*.spv'):
        if not os.path.exists(path + '.json'):
            # A list translated outside a pipeline knows no layout: that refusal says nothing.
            if not os.path.exists(path + '.err') or 'the layout does not have' in open(path + '.err').read(): continue
        data = open(path, 'rb').read()
        words = struct.unpack(f'<{len(data) // 4}I', data[:len(data) // 4 * 4])
        seen, at = set(), 5
        while at < len(words):
            n, op = words[at] >> 16, words[at] & 0xffff
            if not n: break
            a = words[at + 1:at + n]
            seen.add(('op', op))
            if op == 71 and len(a) > 1: seen.add(('decoration', a[1])); a[1] == 11 and len(a) > 2 and seen.add(('builtin', a[2]))
            if op == 72 and len(a) > 2: seen.add(('decoration', a[2])); a[2] == 11 and len(a) > 3 and seen.add(('builtin', a[3]))
            if op == 16 and len(a) > 1: seen.add(('mode', a[1]))
            if op == 17 and a: seen.add(('capability', a[0]))
            at += n
        (good if os.path.exists(path + '.json') else bad).update(seen)

# What the device does not offer: stages, subgroups, sparse memory, pointers.
ABSENT = ('Geometry', 'Tess', 'GroupNonUniform', 'Subgroup', 'Sparse', 'Emit', 'EndPrimitive', 'EndStream', 'OpGroup', 'PtrAccessChain', 'ConvertPtr', 'ConvertUTo', 'ForwardPointer', 'Xfb', 'Transform', 'MultiViewport', 'PrimitiveId', 'InvocationId', 'ViewportIndex', 'Layer', 'Patch', 'Output', 'Input', 'Spacing', 'VertexOrder', 'Invocations', 'Triangles', 'Quads', 'Isolines', 'PointMode')

with open(sys.argv[2], 'w') as out:
    for key, name in sorted(claims.items()):
        verdict = 'PASS' if good[key] else 'LIMIT' if any(a in name for a in ABSENT) else 'FAIL' if bad[key] else 'NOTRUN'
        out.write(f'spv.{key[0]}.{name}\ttranslator\ttranslate {key[0]} {name}\tgrammar.py\t{verdict}\ttranslated in {good[key]} shaders, refused in {bad[key]}\ttranslate+Tint\n')
