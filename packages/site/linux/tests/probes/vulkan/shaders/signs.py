#!/usr/bin/env python3
# signs.py <out folder>: integer instructions whose operands and result differ in signedness, which SPIR-V allows
# and glslang never writes (DXC and rust-gpu do). Same cases.txt and names.json as gen.py.
import itertools, json, os, subprocess, sys
out = sys.argv[1]
os.makedirs(out, exist_ok=True)
# (name, instruction, operands taken from the inputs, result: 'int' | 'uint' | 'bool', operand signs may differ)
G = 'OpExtInst {t} %glsl {f}'
OPS = [('add', 'OpIAdd', 2), ('sub', 'OpISub', 2), ('mul', 'OpIMul', 2), ('udiv', 'OpUDiv', 2), ('sdiv', 'OpSDiv', 2), ('umod', 'OpUMod', 2), ('srem', 'OpSRem', 2), ('smod', 'OpSMod', 2),
       ('shl', 'OpShiftLeftLogical', 2), ('lsr', 'OpShiftRightLogical', 2), ('asr', 'OpShiftRightArithmetic', 2), ('and', 'OpBitwiseAnd', 2), ('or', 'OpBitwiseOr', 2), ('xor', 'OpBitwiseXor', 2),
       ('not', 'OpNot', 1), ('neg', 'OpSNegate', 1), ('count', 'OpBitCount', 1), ('rev', 'OpBitReverse', 1),
       ('lsb', 'FindILsb', 1), ('smsb', 'FindSMsb', 1), ('umsb', 'FindUMsb', 1), ('sabs', 'SAbs', 1), ('ssign', 'SSign', 1), ('umin', 'UMin', 2), ('smin', 'SMin', 2), ('umax', 'UMax', 2), ('smax', 'SMax', 2), ('uclamp', 'UClamp', 3), ('sclamp', 'SClamp', 3)]
CMP = ['OpIEqual', 'OpINotEqual', 'OpUGreaterThan', 'OpSGreaterThan', 'OpUGreaterThanEqual', 'OpSGreaterThanEqual', 'OpULessThan', 'OpSLessThan', 'OpULessThanEqual', 'OpSLessThanEqual']
# in_[20] and in_[21] are scrambled words (one with the top bit), in_[3] is 3, in_[5] is 5.
INPUTS = [(20, 3), (21, 20), (20, 5)]

def shader(checks):
    a = ['OpCapability Shader', '%glsl = OpExtInstImport "GLSL.std.450"', 'OpMemoryModel Logical GLSL450', 'OpEntryPoint GLCompute %main "main"',
         'OpExecutionMode %main LocalSize 1 1 1', 'OpDecorate %arr ArrayStride 4', 'OpMemberDecorate %block 0 Offset 0', 'OpDecorate %block BufferBlock']
    for v, b in (('%in', 0), ('%out', 1)):
        a += [f'OpDecorate {v} DescriptorSet 0', f'OpDecorate {v} Binding {b}']
    a += ['%void = OpTypeVoid', '%fn = OpTypeFunction %void', '%uint = OpTypeInt 32 0', '%int = OpTypeInt 32 1', '%bool = OpTypeBool', '%arr = OpTypeRuntimeArray %uint',
          '%block = OpTypeStruct %arr', '%pblock = OpTypePointer Uniform %block', '%puint = OpTypePointer Uniform %uint', '%in = OpVariable %pblock Uniform', '%out = OpVariable %pblock Uniform', '%z = OpConstant %int 0', '%u1 = OpConstant %uint 1', '%u0 = OpConstant %uint 0']
    a += [f'%k{i} = OpConstant %int {i}' for i in range(32)]
    body = ['%main = OpFunction %void None %fn', '%entry = OpLabel']
    n = 0
    def load(k, t):
        nonlocal n
        n += 1
        body.append(f'%p{n} = OpAccessChain %puint %in %z %k{k}')
        body.append(f'%l{n} = OpLoad %uint %p{n}')
        if t == 'uint':
            return f'%l{n}'
        body.append(f'%b{n} = OpBitcast %int %l{n}')
        return f'%b{n}'
    for i, (op, result, signs, inputs) in enumerate(checks):
        x = [load(inputs[j % 2], signs[j % len(signs)]) for j in range(len(signs))]
        if op[0] == 'shl' or op[0] in ('lsr', 'asr'):
            x[1] = load(3, signs[1])
        if not op[1].startswith('Op'):
            body.append(f'%r{i} = OpExtInst %{result} %glsl {op[1]} ' + ' '.join(x))
        else:
            body.append(f'%r{i} = {op[1]} %{result} ' + ' '.join(x))
        v = f'%r{i}'
        if result == 'bool':
            body.append(f'%s{i} = OpSelect %uint %r{i} %u1 %u0'); v = f'%s{i}'
        elif result == 'int':
            body.append(f'%s{i} = OpBitcast %uint %r{i}'); v = f'%s{i}'
        body.append(f'%o{i} = OpAccessChain %puint %out %z %k{i}')
        body.append(f'OpStore %o{i} {v}')
    return '\n'.join(a + body + ['OpReturn', 'OpFunctionEnd']) + '\n'

lines, names = [], {}
def emit(name, checks):
    path = f'{out}/{name}.spvasm'
    open(path, 'w').write(shader(checks))
    r = subprocess.run(['spirv-as', '--target-env', 'vulkan1.0', path, '-o', path + '.spv'], capture_output=True, text=True)
    if r.returncode == 0:
        r = subprocess.run(['spirv-val', '--target-env', 'vulkan1.0', path + '.spv'], capture_output=True, text=True)
    if r.returncode:
        print('invalid', name, r.stderr[:300], file=sys.stderr)
        return
    names[name] = [f'{c[0][1]} {c[1]} of {" ".join(c[2])} in_{c[3]}' for c in checks]
    lines.append(f'comp {name} {os.path.basename(path)}.spv')

for name, instruction, n in OPS:
    checks = []
    # SPIR-V wants an unsigned result of the unsigned divisions, and BitReverse's operand typed as its result.
    for result in ('uint',) if name in ('udiv', 'umod') else ('int', 'uint'):
        for signs in itertools.product(('int', 'uint'), repeat=n):
            if len(checks) < 16 and (name != 'rev' or signs[0] == result) and (name not in ('udiv', 'umod') or 'int' not in signs):
                checks.append(((name, instruction), result, signs, INPUTS[len(checks) % 3]))
    emit(name, checks)
for instruction in CMP:
    emit(instruction, [((instruction, instruction), 'bool', signs, inputs) for signs in itertools.product(('int', 'uint'), repeat=2) for inputs in INPUTS[:2]])
open(f'{out}/cases.txt', 'w').write('\n'.join(lines) + '\n')
json.dump(names, open(f'{out}/names.json', 'w'))
print(len(lines), 'cases,', sum(len(v) for v in names.values()), 'checks')
