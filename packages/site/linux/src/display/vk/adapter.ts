// The browser's adapter, as the answer to the driver's hello (struct orivon_vk_hello).

const FEATURES: GPUFeatureName[] = ['texture-compression-bc', 'depth32float-stencil8', 'depth-clip-control', 'indirect-first-instance', 'float32-filterable', 'float32-blendable', 'bgra8unorm-storage', 'clip-distances', 'subgroups']

/** The browser's WebGPU, none, or a promise of either where somebody has yet to say whether it may be used. */
export type Source = GPU | undefined | Promise<GPU | undefined>

/** How long an answer is waited for: a person may be reading a question. */
export const ASK_MS = 120_000

/** The WebGPU of `source`, once somebody has said whether it may be used. */
export async function allowedGpu (source: Source): Promise<GPU | undefined> {
  let timer: unknown
  const late = new Promise<undefined>(resolve => { timer = setTimeout(resolve, ASK_MS) })
  try {
    return await Promise.race([Promise.resolve(source), late])
  } finally {
    clearTimeout(timer as number)
  }
}

export async function requestDevice (adapter: GPUAdapter): Promise<GPUDevice> {
  const limits = adapter.limits
  const names = ['maxTextureDimension2D', 'maxTextureDimension3D', 'maxTextureArrayLayers', 'maxBufferSize', 'maxStorageBufferBindingSize', 'maxUniformBufferBindingSize',
    'maxSampledTexturesPerShaderStage', 'maxSamplersPerShaderStage', 'maxStorageBuffersPerShaderStage', 'maxStorageTexturesPerShaderStage', 'maxUniformBuffersPerShaderStage',
    'maxVertexBuffers', 'maxVertexAttributes', 'maxVertexBufferArrayStride', 'maxColorAttachments', 'maxComputeWorkgroupStorageSize', 'maxComputeInvocationsPerWorkgroup',
    'maxComputeWorkgroupSizeX', 'maxComputeWorkgroupSizeY', 'maxComputeWorkgroupSizeZ', 'maxComputeWorkgroupsPerDimension'] as const
  return await adapter.requestDevice({
    requiredFeatures: FEATURES.filter(f => adapter.features.has(f)),
    requiredLimits: Object.fromEntries(names.map(n => [n, limits[n]])),
  })
}

/** `devices` is how many physical devices there are, `discrete` whether this one is the card of its own. */
export function hello (adapter: GPUAdapter | undefined, devices = 1, discrete = false): Uint32Array {
  const words = new Uint32Array(25 + 32 + 3)
  if (adapter === undefined) {
    words[0] = 1
    return words
  }
  const l = adapter.limits
  const flags = (['texture-compression-bc', 'depth32float-stencil8', 'depth-clip-control', 'indirect-first-instance', 'clip-distances', 'subgroups'] as const)
    .reduce((bits, name, i) => adapter.features.has(name) ? bits | (1 << i) : bits, 0)
  const info = adapter.info
  const software = info.isFallbackAdapter === true || /swiftshader|llvmpipe|software/i.test(`${info.vendor} ${info.architecture} ${info.description} ${info.device}`)
  words.set([0, flags, l.maxTextureDimension2D, l.maxTextureDimension3D, l.maxTextureArrayLayers, l.maxSampledTexturesPerShaderStage, l.maxSamplersPerShaderStage,
    l.maxStorageBuffersPerShaderStage, l.maxStorageTexturesPerShaderStage, l.maxUniformBuffersPerShaderStage, l.maxUniformBufferBindingSize,
    Math.min(l.maxStorageBufferBindingSize, 0x7fffffff), l.maxVertexBuffers, Math.floor(Math.min(l.maxBufferSize, 0x40000000) / (1 << 20)), l.maxVertexAttributes,
    l.maxVertexBufferArrayStride, l.maxInterStageShaderVariables, l.maxColorAttachments, l.maxComputeWorkgroupStorageSize, l.maxComputeInvocationsPerWorkgroup,
    l.maxComputeWorkgroupSizeX, l.maxComputeWorkgroupSizeY, l.maxComputeWorkgroupSizeZ, l.maxComputeWorkgroupsPerDimension, software ? 1 : 0])
  const name = new TextEncoder().encode([info.vendor, info.architecture, info.description].filter(Boolean).join(' ') || 'WebGPU').slice(0, 127)
  new Uint8Array(words.buffer, 100).set(name)
  words.set([devices, discrete ? 1 : 0, adapter.features.has('subgroups') ? info.subgroupMaxSize ?? 0 : 0], 25 + 32)
  return words
}
