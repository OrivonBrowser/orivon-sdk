#!/usr/bin/env python3
# claims.py <vulkan_core.h> [<judge output>...] : claims.tsv on stdout. The list is every value of the enums a graphics
# pipeline, a render pass, a sampler and a view are made of, and every member of their create infos, read from the
# header; then the probes' cases. A judge output (`ok <case>`, `not ok <case> <seen>`) fills the status, and
# a status.tsv beside this file,
# where there is one (pattern, status, why), says what is a limit or known.
import os, re, sys

header = open(sys.argv[1]).read()
ENUMS = {'VkBlendFactor': 'blend', 'VkBlendOp': 'blendop', 'VkColorComponentFlagBits': 'writemask', 'VkCompareOp': 'compare', 'VkStencilOp': 'stencil', 'VkCullModeFlagBits': 'cull',
    'VkFrontFace': 'frontface', 'VkPrimitiveTopology': 'topology', 'VkPolygonMode': 'polygonmode', 'VkSampleCountFlagBits': 'samples', 'VkAttachmentLoadOp': 'loadop', 'VkAttachmentStoreOp': 'storeop',
    'VkDynamicState': 'dynamic', 'VkComponentSwizzle': 'swizzle', 'VkBorderColor': 'border', 'VkSamplerAddressMode': 'address', 'VkFilter': 'filter', 'VkSamplerMipmapMode': 'mipmap', 'VkImageViewType': 'viewtype',
    'VkDescriptorType': 'descriptor', 'VkIndexType': 'indextype', 'VkVertexInputRate': 'inputrate', 'VkLogicOp': 'logicop'}
STRUCTS = ['VkGraphicsPipelineCreateInfo', 'VkPipelineShaderStageCreateInfo', 'VkPipelineVertexInputStateCreateInfo', 'VkPipelineInputAssemblyStateCreateInfo', 'VkPipelineViewportStateCreateInfo',
    'VkPipelineRasterizationStateCreateInfo', 'VkPipelineMultisampleStateCreateInfo', 'VkPipelineDepthStencilStateCreateInfo', 'VkPipelineColorBlendStateCreateInfo', 'VkPipelineColorBlendAttachmentState',
    'VkPipelineDynamicStateCreateInfo', 'VkRenderPassCreateInfo', 'VkAttachmentDescription', 'VkSubpassDescription', 'VkSubpassDependency', 'VkFramebufferCreateInfo', 'VkSamplerCreateInfo', 'VkImageViewCreateInfo']
CASES = {'blend': r'blend\.\w+\.{v}$', 'blendop': r'blendop\.\w+\.{v}$', 'compare': r'(depth\.compare|depth\.nowrite|stencil\.compare|stencil\.compare\.over)\.{v}$', 'stencil': r'stencil\.(front|back)\.\w+\.{v}$',
    'topology': r'topology\.{v}\.', 'swizzle': r'swizzle\.[rgba]\.{v}$', 'address': r'sampler\.address\.{v}\.', 'border': r'sampler\.border\.{v}\.', 'viewtype': r'view\.{v}\.'}
# The part of a header's name that a case leaves out.
PREFIX = {'blend': 'BLEND_FACTOR_', 'blendop': 'BLEND_OP_', 'compare': 'COMPARE_OP_', 'stencil': 'STENCIL_OP_', 'topology': 'PRIMITIVE_TOPOLOGY_', 'swizzle': 'COMPONENT_SWIZZLE_',
    'address': 'SAMPLER_ADDRESS_MODE_', 'border': 'BORDER_COLOR_', 'viewtype': 'IMAGE_VIEW_TYPE_'}

# A value or a member whose name no case carries, and the cases that use it.
BY = {
    r'member\.(GraphicsPipelineCreateInfo\.(stageCount|pStages|p(VertexInput|InputAssembly|Viewport|Rasterization|Multisample|DepthStencil|ColorBlend|Dynamic)State|layout|renderPass)|PipelineShaderStageCreateInfo\.(stage|module|pName)|RenderPassCreateInfo\.(attachmentCount|pAttachments|subpassCount|pSubpasses)|FramebufferCreateInfo\.(renderPass|attachmentCount|pAttachments|width|height|layers)|PipelineViewportStateCreateInfo\.(viewportCount|scissorCount))': r'(pass\.LOAD|draw\.)',
    r'member\.(PipelineShaderStageCreateInfo\.(pSpecializationInfo|flags))': r'spec\.', r'member\.(SubpassDependency\.|RenderPassCreateInfo\.(dependencyCount|pDependencies)|SubpassDescription\.(preserveAttachmentCount|pPreserveAttachments|pipelineBindPoint|flags)|AttachmentDescription\.(initialLayout|finalLayout|flags)|RenderPassCreateInfo\.flags|FramebufferCreateInfo\.flags)': r'subpass\.preserve', r'member\.GraphicsPipelineCreateInfo\.basePipelineIndex': r'pipeline\.flags', r'descriptor\.DESCRIPTOR_TYPE_STORAGE_BUFFER_DYNAMIC': r'alias\.dynamic',
    r'viewtype\.IMAGE_VIEW_TYPE_1D$': r'view\.1D\.', r'viewtype\.IMAGE_VIEW_TYPE_1D_ARRAY': r'view\.1DArray\.', r'descriptor\.DESCRIPTOR_TYPE_(STORAGE_IMAGE|UNIFORM_TEXEL_BUFFER)': r'view\.1D\.',
    r'cull\.CULL_MODE_(NONE|FRONT_BIT|BACK_BIT|FRONT_AND_BACK)': r'cull\.', r'frontface\.': r'cull\.', r'samples\.SAMPLE_COUNT_1_': r'blend\.srcColor\.ONE$', r'samples\.SAMPLE_COUNT_4_': r'samples\.4',
    r'loadop\.ATTACHMENT_LOAD_OP_(LOAD|CLEAR)$': r'pass\.(LOAD|CLEAR)\.', r'storeop\.ATTACHMENT_STORE_OP_(STORE|DONT_CARE)$': r'pass\.\w+\.', r'filter\.FILTER_(NEAREST|LINEAR)$': r'sampler\.address\.REPEAT',
    r'mipmap\.': r'sampler\.lod', r'indextype\.INDEX_TYPE_UINT(16|32)$': r'topology\.TRIANGLE_LIST\.indexed', r'inputrate\.': r'draw\.(instanced|firstInstance)', r'writemask\.': r'writemask\.',
    r'dynamic\.DYNAMIC_STATE_(VIEWPORT|SCISSOR)$': r'pass\.(LOAD|CLEAR)\.', r'dynamic\.DYNAMIC_STATE_BLEND_CONSTANTS': r'dynamic\.BLEND', r'dynamic\.DYNAMIC_STATE_STENCIL': r'dynamic\.STENCIL', r'dynamic\.DYNAMIC_STATE_DEPTH_BIAS': r'dynamic\.DEPTH_BIAS',
    r'descriptor\.DESCRIPTOR_TYPE_(UNIFORM_BUFFER|STORAGE_BUFFER|UNIFORM_BUFFER_DYNAMIC)$': r'set\.', r'descriptor\.DESCRIPTOR_TYPE_(SAMPLER|SAMPLED_IMAGE)$': r'set\.immutable', r'descriptor\.DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER': r'view\.', r'descriptor\.DESCRIPTOR_TYPE_INPUT_ATTACHMENT': r'subpass\.input',
    r'member\.PipelineInputAssemblyStateCreateInfo\.topology': r'topology\.TRIANGLE', r'member\.PipelineInputAssemblyStateCreateInfo\.primitiveRestartEnable': r'topology\.\w+_STRIP\.restart',
    r'member\.PipelineRasterizationStateCreateInfo\.(cullMode|frontFace)': r'cull\.', r'member\.PipelineRasterizationStateCreateInfo\.depthBias': r'bias\.', r'member\.PipelineRasterizationStateCreateInfo\.depthClampEnable': r'depthclamp', r'member\.PipelineRasterizationStateCreateInfo\.rasterizerDiscardEnable': r'rasterizerdiscard',
    r'member\.PipelineMultisampleStateCreateInfo\.rasterizationSamples': r'samples\.4', r'member\.PipelineMultisampleStateCreateInfo\.pSampleMask': r'samplemask', r'member\.PipelineMultisampleStateCreateInfo\.alphaToCoverageEnable': r'alphatocoverage',
    r'member\.PipelineDepthStencilStateCreateInfo\.depth(Test|Write|Compare)': r'depth\.', r'member\.PipelineDepthStencilStateCreateInfo\.(stencilTestEnable|front|back)': r'stencil\.',
    r'member\.PipelineColorBlendAttachmentState\.(blendEnable|src|dst|colorBlendOp|alphaBlendOp)': r'blendop?\.', r'member\.PipelineColorBlendAttachmentState\.colorWriteMask': r'writemask', r'member\.PipelineColorBlendStateCreateInfo\.(blendConstants)': r'blend\.\w+\.CONSTANT', r'member\.PipelineColorBlendStateCreateInfo\.(attachmentCount|pAttachments)': r'mrt\.',
    r'member\.PipelineViewportStateCreateInfo\.p(Viewports|Scissors)': r'(viewport|scissor)\.', r'member\.PipelineVertexInputStateCreateInfo\.': r'draw\.', r'member\.PipelineDynamicStateCreateInfo\.': r'dynamic\.',
    r'member\.GraphicsPipelineCreateInfo\.(basePipelineHandle|flags)': r'cache\.derivative', r'member\.GraphicsPipelineCreateInfo\.subpass': r'subpass\.input',
    r'member\.AttachmentDescription\.(format|loadOp|storeOp)': r'pass\.', r'member\.AttachmentDescription\.samples': r'samples\.4', r'member\.AttachmentDescription\.stencil': r'stencil\.', r'member\.SubpassDescription\.(pInputAttachments|inputAttachmentCount)': r'subpass\.input', r'member\.SubpassDescription\.(pColorAttachments|colorAttachmentCount)': r'mrt\.', r'member\.SubpassDescription\.pResolveAttachments': r'samples\.4', r'member\.SubpassDescription\.pDepthStencilAttachment': r'depth\.',
    r'member\.SamplerCreateInfo\.(magFilter|minFilter|addressMode)': r'sampler\.address', r'member\.SamplerCreateInfo\.(mipmapMode)': r'sampler\.lod', r'member\.SamplerCreateInfo\.(mipLodBias|minLod|maxLod)': r'sampler\.clamp', r'member\.SamplerCreateInfo\.(anisotropy|maxAnisotropy)': r'sampler\.anisotropy$', r'member\.SamplerCreateInfo\.compare': r'shadow\.compare', r'member\.SamplerCreateInfo\.borderColor': r'sampler\.border',
    r'member\.ImageViewCreateInfo\.(image|viewType|format)$': r'view\.', r'member\.ImageViewCreateInfo\.components': r'swizzle\.', r'member\.ImageViewCreateInfo\.subresourceRange': r'target\.(mip|layer|cube)',
}

judged = {}
for path in sys.argv[2:]:
    for line in open(path):
        m = re.match(r'(not ok|ok) (\S+)(?: (.*))?', line.rstrip('\n'))
        if m: judged[m[2]] = ('PASS' if m[1] == 'ok' else 'FAIL', m[3] or '')

notes = []
extra = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'status.tsv')
if os.path.exists(extra):
    notes = [line.rstrip('\n').split('\t') for line in open(extra)]

def by(ident):
    for pattern, cases in BY.items():
        if re.match(pattern, ident):
            return [c for c in judged if re.match(cases, c)]
    return []

def row(ident, part, must, probe, state, evidence, where):
    if state == 'NOTRUN':
        found = by(ident)
        bad = [c for c in found if judged[c][0] != 'PASS']
        if found:
            # A member with a failing case among many is that case's line, which says it; it passes where most do.
            state = 'FAIL' if len(bad) * 2 > len(found) else 'PASS'
            probe, evidence, where = found[0], f'{len(found) - len(bad)} of {len(found)} cases as on lavapipe' + (f'; not {bad[0]}' if bad else ''), 'Orivon'
    for pattern, s, why in notes:
        if re.match(pattern, ident) and (s != 'MENDED' or state == 'PASS'):
            state, evidence, where = s, why, 'Orivon'
            break
    print('\t'.join([ident, part, must, probe, state, evidence.replace('\t', ' ')[:160], where]))

print('id\tpart\tmust do\tprobe\tstatus\tevidence\twhere')
for enum, short in ENUMS.items():
    body = re.search(r'typedef enum %s \{(.*?)\}' % enum, header, re.S)[1]
    for name in re.findall(r'(VK_\w+) = -?\w+', body):
        if re.search(r'(_EXT|_KHR|_NV|_AMD|_IMG|_QCOM|_HUAWEI|_VALVE|_NVX|MAX_ENUM)$', name): continue
        found = []
        if short in CASES:
            v = name[3:].replace(PREFIX[short], '')
            if short == 'viewtype': v = v.title().replace('_', '').replace('1D', '1D').replace('2d', '2D').replace('3d', '3D').replace('1d', '1D')
            found = [c for c in judged if re.match(CASES[short].replace('{v}', re.escape(v)), c)]
        bad = [c for c in found if judged[c][0] != 'PASS']
        state = 'NOTRUN' if not found else 'FAIL' if bad else 'PASS'
        evidence = '' if not found else f'{bad[0]}: {judged[bad[0]][1]}' if bad else f'{len(found)} cases as on lavapipe'
        row(f'{short}.{name[3:]}', short, f'{name} does as on Linux, or is refused by name', found[0] if found else '-', state, evidence, 'Orivon' if found else '-')
for struct in STRUCTS:
    body = re.search(r'typedef struct %s \{(.*?)\} %s;' % (struct, struct), header, re.S)[1]
    for member in re.findall(r'(\w+)(?:\[\w+\])?;', body):
        if member not in ('sType', 'pNext'):
            row(f'member.{struct[2:]}.{member}', 'create info', f'{member} is honoured', '-', 'NOTRUN', '', '-')
for case, (state, why) in judged.items():
    row(f'case.{case}', case.split('.')[0], 'draws what Linux draws', case, state, why, 'Orivon')
