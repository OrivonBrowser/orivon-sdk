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
for name, cases in groups.items():
    open(f'{sys.argv[2]}/cases-{name}.txt', 'w').write('\n'.join(cases) + '\n')
    print(name, len(cases))
