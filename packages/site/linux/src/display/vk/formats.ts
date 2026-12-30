// VkFormat and the other numbers of Vulkan, as WebGPU names.

export interface Format { gpu: GPUTextureFormat, bytes: number, block: number, depth?: boolean, stencil?: boolean, /** Its alpha reads as one. */ opaque?: boolean, sample: 'float' | 'uint' | 'sint' }

const f = (gpu: GPUTextureFormat, bytes: number, block = 1): Format => ({
  gpu, bytes, block, sample: gpu.endsWith('uint') ? 'uint' : gpu.endsWith('sint') ? 'sint' : 'float',
  ...(gpu.startsWith('depth') ? { depth: true } : {}), ...(gpu.includes('stencil') ? { stencil: true } : {}),
})

export const FORMATS: ReadonlyMap<number, Format> = new Map<number, Format>([
  [9, f('r8unorm', 1)], [10, f('r8snorm', 1)], [13, f('r8uint', 1)], [14, f('r8sint', 1)],
  [16, f('rg8unorm', 2)], [17, f('rg8snorm', 2)], [20, f('rg8uint', 2)], [21, f('rg8sint', 2)],
  [37, f('rgba8unorm', 4)], [38, f('rgba8snorm', 4)], [41, f('rgba8uint', 4)], [42, f('rgba8sint', 4)], [43, f('rgba8unorm-srgb', 4)],
  [44, f('bgra8unorm', 4)], [50, f('bgra8unorm-srgb', 4)], [51, f('rgba8unorm', 4)], [52, f('rgba8snorm', 4)], [55, f('rgba8uint', 4)], [56, f('rgba8sint', 4)], [57, f('rgba8unorm-srgb', 4)],
  [68, f('rgb10a2uint', 4)],
  [64, f('rgb10a2unorm', 4)], [122, f('rg11b10ufloat', 4)], [123, f('rgb9e5ufloat', 4)],
  [74, f('r16uint', 2)], [75, f('r16sint', 2)], [76, f('r16float', 2)], [81, f('rg16uint', 4)], [82, f('rg16sint', 4)], [83, f('rg16float', 4)],
  [95, f('rgba16uint', 8)], [96, f('rgba16sint', 8)], [97, f('rgba16float', 8)],
  [98, f('r32uint', 4)], [99, f('r32sint', 4)], [100, f('r32float', 4)], [101, f('rg32uint', 8)], [102, f('rg32sint', 8)], [103, f('rg32float', 8)],
  [107, f('rgba32uint', 16)], [108, f('rgba32sint', 16)], [109, f('rgba32float', 16)],
  [124, f('depth16unorm', 2)], [125, f('depth24plus', 4)], [126, f('depth32float', 4)], /* Stencil alone lives beside a depth nobody reads: a shader may then write depth, as Vulkan lets it. */
  [127, { gpu: 'depth24plus-stencil8', bytes: 1, block: 1, stencil: true, sample: 'uint' }],
  [129, f('depth24plus-stencil8', 4)], [130, f('depth32float-stencil8', 5)],
  [133, f('bc1-rgba-unorm', 8, 4)], [134, f('bc1-rgba-unorm-srgb', 8, 4)], [135, f('bc2-rgba-unorm', 16, 4)], [136, f('bc2-rgba-unorm-srgb', 16, 4)],
  [137, f('bc3-rgba-unorm', 16, 4)], [138, f('bc3-rgba-unorm-srgb', 16, 4)], [139, f('bc4-r-unorm', 8, 4)], [140, f('bc4-r-snorm', 8, 4)], [141, f('bc5-rg-unorm', 16, 4)], [142, f('bc5-rg-snorm', 16, 4)],
  // Without alpha the views are swizzled to one (gpu/vk/device.c).
  [131, { ...f('bc1-rgba-unorm', 8, 4), opaque: true }], [132, { ...f('bc1-rgba-unorm-srgb', 8, 4), opaque: true }], [144, f('bc6h-rgb-float', 16, 4)],
  [143, f('bc6h-rgb-ufloat', 16, 4)], [145, f('bc7-rgba-unorm', 16, 4)], [146, f('bc7-rgba-unorm-srgb', 16, 4)],
])

export const VERTEX: ReadonlyMap<number, GPUVertexFormat> = new Map<number, GPUVertexFormat>([
  [9, 'unorm8'], [10, 'snorm8'], [13, 'uint8'], [14, 'sint8'], [70, 'unorm16'], [71, 'snorm16'], [74, 'uint16'], [75, 'sint16'], [76, 'float16'], [51, 'unorm8x4'], [52, 'snorm8x4'], [55, 'uint8x4'], [56, 'sint8x4'],
  [16, 'unorm8x2'], [17, 'snorm8x2'], [20, 'uint8x2'], [21, 'sint8x2'], [37, 'unorm8x4'], [38, 'snorm8x4'], [41, 'uint8x4'], [42, 'sint8x4'],
  [44, 'unorm8x4-bgra'], [64, 'unorm10-10-10-2'], [77, 'unorm16x2'], [78, 'snorm16x2'], [81, 'uint16x2'], [82, 'sint16x2'], [83, 'float16x2'],
  [91, 'unorm16x4'], [92, 'snorm16x4'], [95, 'uint16x4'], [96, 'sint16x4'], [97, 'float16x4'],
  [98, 'uint32'], [99, 'sint32'], [100, 'float32'], [101, 'uint32x2'], [102, 'sint32x2'], [103, 'float32x2'],
  [104, 'uint32x3'], [105, 'sint32x3'], [106, 'float32x3'], [107, 'uint32x4'], [108, 'sint32x4'], [109, 'float32x4'],
])

export const COMPARE: readonly GPUCompareFunction[] = ['never', 'less', 'equal', 'less-equal', 'greater', 'not-equal', 'greater-equal', 'always']
export const STENCIL: readonly GPUStencilOperation[] = ['keep', 'zero', 'replace', 'increment-clamp', 'decrement-clamp', 'invert', 'increment-wrap', 'decrement-wrap']
export const FACTOR: readonly GPUBlendFactor[] = ['zero', 'one', 'src', 'one-minus-src', 'dst', 'one-minus-dst', 'src-alpha', 'one-minus-src-alpha',
  'dst-alpha', 'one-minus-dst-alpha', 'constant', 'one-minus-constant', 'constant', 'one-minus-constant', 'src-alpha-saturated']
export const BLEND: readonly GPUBlendOperation[] = ['add', 'subtract', 'reverse-subtract', 'min', 'max']
export const TOPOLOGY: readonly GPUPrimitiveTopology[] = ['point-list', 'line-list', 'line-strip', 'triangle-list', 'triangle-strip']
