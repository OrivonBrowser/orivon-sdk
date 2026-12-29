#!/usr/bin/env python3
# reduce.py <VK-GL-CTS checkout>: a deqp-vk with the shader groups only (glsl, spirv_assembly, compute, ubo, ssbo,
# subgroups, info), for tests/vk/cts/build.sh in place of its own reduction. The tests are untouched.
import re, sys
root = sys.argv[1] + '/external/vulkancts/modules/vulkan'
def edit(path, fn):
    s = open(path).read()
    open(path, 'w').write(fn(s))
libs = ['tcutil', 'vkutil', 'glutil', 'deqp-vk-util', 'deqp-vk-spirv-assembly', 'deqp-vk-shaderrender', 'deqp-vk-shaderexecutor', 'deqp-vk-ubo', 'deqp-vk-ssbo', 'deqp-vk-compute', 'deqp-vk-subgroups', 'deqp-vk-amber', 'deqp-vk-custom-instances-devices-util']
edit(root + '/CMakeLists.txt', lambda s: re.sub(r'set\(DEQP_VK_LIBS\n.*?\)\n', 'set(DEQP_VK_LIBS\n\t' + '\n\t'.join(libs) + '\n\t)\n', s, count=1, flags=re.S).replace('list(APPEND DEQP_VK_LIBS\n\tdeqp-vk-video\n)', ''))
def package(s):
    a = s.index('void TestPackage::init(void)'); b = s.index('#endif', s.index('void ExperimentalTestPackage::init(void)'))
    groups = [('info', 'info::createTests'), ('spirv_assembly', 'SpirVAssembly::createTests'), ('glsl', 'createGlslTests'), ('ubo', 'ubo::createTests'), ('ssbo', 'ssbo::createTests'), ('compute', 'compute::createTests'), ('subgroups', 'subgroups::createTests')]
    body = 'void TestPackage::init(void)\n{\n' + ''.join(f'    addRootChild("{n}", m_caseListFilter, {f});\n' for n, f in groups) + '}\n\nvoid AmberTestPackage::init()\n{\n}\n\nvoid ExperimentalTestPackage::init(void)\n{\n}\n\n'
    return s[:a] + body + s[b:]
edit(root + '/vktTestPackage.cpp', package)
tools = sys.argv[1] + '/external/spirv-tools/src/CMakeLists.txt'
edit(tools, lambda s: s.replace('set(CMAKE_POSITION_INDEPENDENT_CODE ON)', 'set(CMAKE_POSITION_INDEPENDENT_CODE OFF)'))
