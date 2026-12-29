#!/usr/bin/env python3
# list.py [vk.xml]: every claim the Vulkan library makes, from the registry: a command, a feature, a limit,
# a property or a format with one feature bit. Prints "id<TAB>part<TAB>what"; gen.py makes the probe's tables.
import re, sys, xml.etree.ElementTree as ET
XML = '/usr/share/vulkan/registry/vk.xml'
reg = None
ANNOUNCED = ['VK_KHR_surface', 'VK_KHR_wayland_surface', 'VK_KHR_get_physical_device_properties2', 'VK_KHR_swapchain', 'VK_KHR_maintenance1', 'VK_KHR_portability_subset']
CORE = ['VK_VERSION_1_0', 'VK_VERSION_1_1']
api = lambda e: 'vulkan' in e.get('api', 'vulkan').split(',')
def commands():
    out, seen = [], set()
    for f in reg.findall('feature'):
        if not api(f): continue
        if not (f.get('number') in ('1.0', '1.1')): continue
        for r in f.findall('require'):
            for c in r.findall('command'):
                if c.get('name') not in seen: seen.add(c.get('name')); out.append((c.get('name'), f.get('name')))
    for e in reg.findall('extensions/extension'):
        if e.get('name') not in ANNOUNCED: continue
        for r in e.findall('require'):
            dep = r.get('depends', '')
            if 'VK_VERSION_1_2' in dep or 'VK_KHR_device_group' in dep and 'VK_VERSION_1_1' not in dep: continue
            for c in r.findall('command'):
                if c.get('name') not in seen: seen.add(c.get('name')); out.append((c.get('name'), e.get('name')))
    return out
def members(name):
    t = reg.find("types/type[@name='%s']" % name)
    return [m.find('name').text for m in t.findall('member') if api(m)]
def formats():
    out = []
    for e in reg.find("enums[@name='VkFormat']").findall('enum'):
        if e.get('alias') is None and e.get('name') != 'VK_FORMAT_UNDEFINED' and api(e):
            out.append((e.get('name'), int(e.get('value'))))
    return out
BITS = ['SAMPLED_IMAGE', 'STORAGE_IMAGE', 'STORAGE_IMAGE_ATOMIC', 'UNIFORM_TEXEL_BUFFER', 'STORAGE_TEXEL_BUFFER', 'STORAGE_TEXEL_BUFFER_ATOMIC',
        'VERTEX_BUFFER', 'COLOR_ATTACHMENT', 'COLOR_ATTACHMENT_BLEND', 'DEPTH_STENCIL_ATTACHMENT', 'BLIT_SRC', 'BLIT_DST', 'SAMPLED_IMAGE_FILTER_LINEAR', 'TRANSFER_SRC', 'TRANSFER_DST']
def load(path=XML):
    global reg
    reg = ET.parse(path).getroot()
def main():
    load(sys.argv[1] if len(sys.argv) > 1 else XML)
    for n, of in commands():
        print('cmd.%s\t%s\texported, found by vkGet*ProcAddr and does what it says' % (n, of))
    for n in members('VkPhysicalDeviceFeatures'):
        print('feature.%s\tfeatures\ttrue: it works; false: asking for it is refused' % n)
    for n in members('VkPhysicalDeviceLimits'):
        print('limit.%s\tlimits\treported, meets the minimum of 1.1 and holds when used' % n)
    for s in ['VkPhysicalDeviceProperties', 'VkPhysicalDeviceSparseProperties', 'VkPhysicalDeviceMaintenance3Properties', 'VkPhysicalDeviceIDProperties',
              'VkPhysicalDeviceMultiviewProperties', 'VkPhysicalDevicePointClippingProperties', 'VkPhysicalDeviceProtectedMemoryProperties', 'VkPhysicalDeviceSubgroupProperties']:
        for n in members(s):
            if n not in ('sType', 'pNext', 'limits', 'sparseProperties'): print('property.%s.%s\tproperties\treported and true' % (s.replace('VkPhysicalDevice', ''), n))
    for n, v in formats():
        print('format.%s\tformats\tevery feature bit claimed (buffer, linear, optimal) works; image format query agrees with creation' % n[len('VK_FORMAT_'):])
if __name__ == '__main__': main()
