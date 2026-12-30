#!/usr/bin/env python3
# Case lists: each group sampled at even steps over its subgroups, without what is not Vulkan 1.1 core.
import os, sys, collections, re
# shards.py <VK-GL-CTS checkout> <out folder>
root = sys.argv[1] + '/external/vulkancts/mustpass/main/vk-default'
os.makedirs(sys.argv[2], exist_ok=True)
skip = re.compile(r'\.(dynamic_rendering|dynamic_rendering_local_read|fast_linked_library|pipeline_library|shader_object\w*|synchronization2|imageless\w*)\.|astc_|etc2_|eac_|\.ycbcr|mesh|sparse|multiview|maintenance[4-9]|_ext\.|compressed')
def sample(name, files, total):
    groups = collections.defaultdict(list)
    for f in files:
        for c in open(os.path.join(root, f)).read().split():
            if not skip.search(c): groups['.'.join(c.split('.')[:4])].append(c)
    per = max(2, total // max(1, len(groups)))
    out = []
    for g, cases in groups.items():
        step = max(1, len(cases) // per)
        out += cases[::step][:per]
    open(f'{sys.argv[2]}/{name}.txt', 'w').write('\n'.join(out) + '\n')
    print(name, len(out), 'of', sum(map(len, groups.values())), 'groups', len(groups))
p = 'pipeline/monolithic'
def mono(*names): return [f'{p}/{n}.txt' for n in names if os.path.exists(f'{root}/{p}/{n}.txt')]
sample('renderpasses', ['renderpasses.txt'], 500)
sample('draw', ['draw.txt'], 400)
sample('dynamic', ['dynamic-state.txt'], 200)
sample('fragment', ['fragment-operations.txt', 'clipping.txt'], 300)
sample('raster', ['rasterization.txt'], 300)
sample('pipe-blend', mono('blend', 'depth', 'stencil'), 500)
sample('pipe-sample', mono('sampler', 'image-view', 'image'), 500)
sample('pipe-input', mono('input-assembly', 'vertex-input', 'push-constant', 'dynamic-offset'), 500)
sample('pipe-ms', mono('multisample', 'render-to-image', 'pipeline-cache', 'early-destroy', 'timestamp', 'push-descriptor'), 300)
sample('texture', ['texture.txt'], 400)
sample('binding', ['binding-model.txt'], 300)
sample('image', ['image/' + f for f in os.listdir(f'{root}/image')], 300)
