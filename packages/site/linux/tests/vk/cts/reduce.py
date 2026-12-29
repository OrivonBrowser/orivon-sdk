#!/usr/bin/env python3
# reduce.py <VK-GL-CTS checkout>: builds deqp-vk with only the groups that are measured. The tests are untouched;
# what names the other groups is taken out, from a copy of each file kept beside it (.orig).
import re, sys, os
root = sys.argv[1] + '/external/vulkancts/modules/vulkan'
keep = ['api', 'pipeline', 'memory', 'draw', 'renderpass', 'image', 'shader_object']
def edit(path, fn):
    p = os.path.join(root, path); s = open(p).read()
    if not os.path.exists(p + '.orig'): open(p + '.orig', 'w').write(s)
    s = open(p + '.orig').read()
    open(p, 'w').write(fn(s))
def top(s):
    s = re.sub(r'^add_subdirectory\((\w+)\)\n', lambda m: m.group(0) if m.group(1) in keep + ['util', 'amber', 'sc', 'video', 'wsi', 'ycbcr'] else '', s, flags=re.M)
    libs = ['tcutil', 'vkutil', 'glutil', 'deqp-vk-api', 'deqp-vk-pipeline', 'deqp-vk-memory', 'deqp-vk-draw', 'deqp-vk-render-pass', 'deqp-vk-custom-instances-devices-util']
    s = re.sub(r'set\(DEQP_VK_LIBS\n.*?\)\n', 'set(DEQP_VK_LIBS\n\t' + '\n\t'.join(libs) + '\n\t)\n', s, count=1, flags=re.S)
    s = s.replace('list(APPEND DEQP_VK_LIBS\n\tdeqp-vk-video\n)', '')
    s = re.sub(r'^add_deqp_module_skip_android\(deqp-vksc.*\n', '', s, flags=re.M)
    return s
edit('CMakeLists.txt', top)
def package(s):
    wanted = {'vktTestPackage.hpp', 'vktTestGroupUtil.hpp', 'vktApiTests.hpp', 'vktPipelineTests.hpp', 'vktRenderPassTests.hpp', 'vktMemoryTests.hpp', 'vktDrawTests.hpp', 'vktInfoTests.hpp'}
    s = re.sub(r'#include "(vkt\w+\.hpp)"\n', lambda m: m.group(0) if m.group(1) in wanted or m.group(1) in ('vktContextManager.hpp',) else '', s)
    a = s.index('// GLSL shader tests'); b = s.index('BaseTestPackage::BaseTestPackage(')
    s = s[:a] + s[b:]
    a = s.index('tcu::TestCaseGroup *createGlslTests(tcu::TestContext &testCtx, const std::string &name)'); b = s.index('#ifdef CTS_USES_VULKAN\n', a)
    s = s[:a] + s[b:]
    a = s.index('void TestPackage::init(void)'); b = s.index('#endif', s.index('void ExperimentalTestPackage::init(void)'))
    body = 'void TestPackage::init(void)\n{\n' + ''.join(f'    addRootChild("{n}", m_caseListFilter, {f});\n' for n, f in [('info', 'info::createTests'), ('api', 'api::createTests'), ('memory', 'memory::createTests'), ('pipeline', 'pipeline::createTests'), ('renderpasses', 'createRenderPassesTests'), ('draw', 'Draw::createTests')]) + '}\n\nvoid AmberTestPackage::init()\n{\n}\n\nvoid ExperimentalTestPackage::init(void)\n{\n}\n\n'
    return s[:a] + body + s[b:]
edit('vktTestPackage.cpp', package)
def api(s):
    a = s.index('void createApiTests(tcu::TestCaseGroup *apiTests)'); e = s.index('\n}', a) + 2
    s = s[:a] + 'void createApiTests(tcu::TestCaseGroup *apiTests)\n{\n    apiTests->addChild(createSmokeTests(apiTests->getTestContext()));\n    apiTests->addChild(api::createFeatureInfoTests(apiTests->getTestContext()));\n}' + s[e:]
    a = s.index('void createBufferViewTests('); e = s.index('\n}', a) + 2
    s = s[:a] + s[e:]
    return re.sub(r'#include "(vktApi\w+\.hpp)"\n', lambda m: m.group(0) if m.group(1) in ('vktApiTests.hpp', 'vktApiSmokeTests.hpp', 'vktApiFeatureInfo.hpp') else '', s)
edit('api/vktApiTests.cpp', api)
def pipeline(s):
    head = s[:s.index('#include "vktPipelineTests.hpp"')]
    return head + '''#include "vktPipelineTests.hpp"
#include "vktPipelineBlendTests.hpp"
#include "vktTestGroupUtil.hpp"

namespace vkt
{
namespace pipeline
{
namespace
{
void createMonolithic(tcu::TestCaseGroup *group)
{
    group->addChild(createBlendTests(group->getTestContext(), vk::PIPELINE_CONSTRUCTION_TYPE_MONOLITHIC));
}
void createPipelineTests(tcu::TestCaseGroup *pipelineTests)
{
    pipelineTests->addChild(createTestGroup(pipelineTests->getTestContext(), "monolithic", createMonolithic));
}
} // namespace

tcu::TestCaseGroup *createTests(tcu::TestContext &testCtx, const std::string &name)
{
    return createTestGroup(testCtx, name, createPipelineTests);
}

} // namespace pipeline
} // namespace vkt
'''
edit('pipeline/vktPipelineTests.cpp', pipeline)
def plcmake(s):
    keepsrc = ('vktPipelineTests', 'vktPipelineBlendTests', 'vktPipelineBlendTestsCommon', 'vktPipelineDualBlendTests', 'vktPipelineClearUtil', 'vktPipelineImageUtil', 'vktPipelineVertexUtil', 'vktPipelineReferenceRenderer', 'vktPipelineUniqueRandomIterator')
    return re.sub(r'^\t(vktPipeline\w+)\.[ch]pp\n', lambda m: m.group(0) if m.group(1) in keepsrc else '', s, flags=re.M)
# The draw tests link the image module's helper library, and nothing else of it.
edit('image/CMakeLists.txt', lambda s: s[:s.index('target_link_libraries(deqp-vk-image-util  tcutil vkutil)')] + 'target_link_libraries(deqp-vk-image-util  tcutil vkutil)\n')
edit('shader_object/CMakeLists.txt', lambda s: s[:s.index('add_library(deqp-vk-shader-object STATIC')])
edit('memory/CMakeLists.txt', lambda s: s.replace('target_link_libraries(deqp-vk-memory tcutil vkutil)', 'target_link_libraries(deqp-vk-memory deqp-vk-util tcutil vkutil)'))
edit('pipeline/CMakeLists.txt', lambda s: plcmake(s) + 'target_link_libraries(deqp-vk-pipeline deqp-vk-shader-object-util deqp-vk-util)\n')
# At -O2 and above clang takes over 13 GB on the indirect draw tests when it builds for wasm: that one file is built at -O1.
edit('draw/CMakeLists.txt', lambda s: s + 'target_link_libraries(deqp-vk-draw deqp-vk-amber deqp-vk-util)\n'
     'if (CMAKE_SYSTEM_PROCESSOR STREQUAL "wasm32")\n  set_source_files_properties(vktDrawIndirectTest.cpp PROPERTIES COMPILE_OPTIONS "-O1")\nendif ()\n')
# The SPIR-V tools ask for position independent code, which would need the sysroot built for it.
tools = sys.argv[1] + '/external/spirv-tools/src/CMakeLists.txt'
text = open(tools).read().replace('set(CMAKE_POSITION_INDEPENDENT_CODE ON)', 'set(CMAKE_POSITION_INDEPENDENT_CODE OFF)')
open(tools, 'w').write(text)
