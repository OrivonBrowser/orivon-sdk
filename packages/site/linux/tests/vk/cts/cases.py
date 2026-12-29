#!/usr/bin/env python3
# cases.py <list of all cases> <out folder>: the case lists of a run. <list> is what
# `deqp-vk --deqp-runmode=stdout-caselist` prints. The two large groups are sampled at even steps.
import sys
all_cases = [line.split()[1] for line in open(sys.argv[1]) if line.startswith('TEST:')]
def of(path):
    return [c for c in all_cases if c.startswith('dEQP-VK.' + path + '.')]
blend = of('pipeline.monolithic.blend')
groups = {
    'smoke': of('api.smoke'),
    'info': of('api.info'),
    'draw': of('draw.renderpass.simple_draw'),
    'rp': of('renderpasses.renderpass1.suballocation.simple'),
    'blend': of('pipeline.monolithic.blend.format')[::40] + of('pipeline.monolithic.blend.dual_source')[::400]
             + [c for c in blend if c.split('.')[4] not in ('format', 'dual_source')],
    'memory': of('memory.mapping')[::20],
}
def sample(path, most):
    cases = of(path)
    step = max(1, len(cases) // most)
    return cases[::step]


# The API, memory, synchronization, query, window and robustness groups: every second-level group, at even steps.
for group, most in (('api', 150), ('memory', 120), ('synchronization', 150), ('query_pool', 150), ('robustness', 80)):
    seen = sorted({c.split('.')[2] for c in of(group)})
    seen = [g for g in seen if g not in ('smoke', 'info', 'external', 'win32_keyed_mutex', 'cross_instance', 'timeline_semaphore')]
    for part in seen:
        groups[f'{group}-{part}'] = sample(f'{group}.{part}', most)
groups['wsi-wayland'] = sample('wsi.wayland', 400)
groups['wsi-surface'] = of('wsi.wayland.surface')
for name, cases in groups.items():
    open(f'{sys.argv[2]}/cases-{name}.txt', 'w').write('\n'.join(cases) + '\n')
    print(name, len(cases))
