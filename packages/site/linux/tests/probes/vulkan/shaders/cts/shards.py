#!/usr/bin/env python3
# shards.py <VK-GL-CTS checkout> <out folder>: the shader groups, each sampled at even steps over its subgroups,
# without what needs a feature the device does not offer. Then tests/probes/vulkan/draw/cts/parse.py reads the results.
import collections, os, re, sys
root = sys.argv[1] + '/external/vulkancts/mustpass/main/vk-default'
os.makedirs(sys.argv[2], exist_ok=True)
skip = re.compile(r'16bit|8bit|float16|int16|int8|int64|float64|double|ray|mesh|task|tess|geom|sparse|cooperative|maintenance[4-9]|ycbcr|subgroup_uniform|physical_storage|device_group|multiview|demote|clock|bfloat|float8|integer_dot|descriptor_heap|maximal_reconv|untyped|_khr|_ext\b|khr_|ext_')
for name, total in (('glsl', 1600), ('spirv-assembly', 1100), ('compute', 250), ('ubo', 300), ('ssbo', 350), ('subgroups', 60)):
    groups = collections.defaultdict(list)
    for case in open(f'{root}/{name}.txt').read().split():
        if not skip.search(case):
            groups['.'.join(case.split('.')[:4])].append(case)
    per = max(1, total // max(1, len(groups)))
    out = []
    for cases in groups.values():
        out += cases[::max(1, len(cases) // per)][:per]
    open(f'{sys.argv[2]}/{name}.txt', 'w').write('\n'.join(out) + '\n')
    print(name, len(out), 'of', sum(map(len, groups.values())), 'groups', len(groups))
