#!/usr/bin/env python3
# gen-procs.py <vulkan_core.h> <out> <source>...: the table vkGetInstanceProcAddr looks in. Fails when a
# Vulkan 1.0 or 1.1 command is not exported by a source.
import os, re, sys
core, out, sources = sys.argv[1], sys.argv[2], sys.argv[3:]
have = set()
for s in sources:
    have |= set(re.findall(r'^OVK [^\n]*?VKAPI_CALL (vk\w+)\(', open(s).read(), re.M))
text = open(core).read()
text = text[text.index('#define VK_VERSION_1_0'):text.index('#define VK_VERSION_1_2')]
wanted = re.findall(r'VKAPI_CALL (vk\w+)\(', text)
bad = [n for n in wanted if n not in have]
if bad:
    sys.exit('not exported: ' + ' '.join(bad))
whole = open(core).read()
of_device = set(re.findall(r'VKAPI_CALL (vk\w+)\(\s*Vk(?:Device|Queue|CommandBuffer)\b', whole))
lines = ['static const struct proc procs[] = {']
lines += ['  P(%s, %d),' % (n, n in of_device) for n in sorted(have - {'vkGetInstanceProcAddr', 'vkGetDeviceProcAddr'})]
# The names the extensions had before 1.1 and 1.3 took them in.
for n in sorted(have):
    if (n.endswith('2') and n.startswith('vkGetPhysicalDevice')) or n in ('vkGetBufferMemoryRequirements2', 'vkGetImageMemoryRequirements2', 'vkBindBufferMemory2', 'vkBindImageMemory2', 'vkTrimCommandPool', 'vkGetImageSparseMemoryRequirements2', 'vkGetDescriptorSetLayoutSupport'):
        lines.append('  ALIAS(%sKHR, %s, %d),' % (n, n, n in of_device))
lines.append('};')
open(out, 'w').write('\n'.join(lines) + '\n')
