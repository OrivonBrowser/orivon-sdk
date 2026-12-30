#!/usr/bin/env python3
# gen.py <out.h> [vk.xml]: the names the probes walk, from the registry: commands, features and formats.
import sys, list as claims
out = sys.argv[1]
claims.load(*sys.argv[2:3])
with open(out, 'w') as h:
    h.write('static const struct { const char *name, *of; } commands[] = {\n')
    for n, of in claims.commands():
        h.write('  { "%s", "%s" },\n' % (n, of))
    h.write('};\nstatic const char *const feature_names[] = {\n')
    h.write(''.join('  "%s",\n' % n for n in claims.members('VkPhysicalDeviceFeatures')))
    h.write('};\nstatic const struct { const char *name; VkFormat format; } all_formats[] = {\n')
    for n, v in claims.formats():
        if v < 1000000000:
            h.write('  { "%s", (VkFormat)%d },\n' % (n[len('VK_FORMAT_'):], v))
    h.write('};\n')
