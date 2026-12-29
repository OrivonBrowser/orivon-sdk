/* What each format can do on WebGPU. src/display/vk/formats.ts maps the same numbers. */
#include "ovk.h"

enum { S = 1, F = 2, C = 4, B = 8, T = 16 /* storage */, D = 32, X = 64 /* block compressed */, O = 128 /* one sample only */ };
struct format { VkFormat format; uint8_t bytes, can; };
static const struct format formats[] = {
  { VK_FORMAT_R8_UNORM, 1, S|F|C|B }, { VK_FORMAT_R8_SNORM, 1, S|F }, { VK_FORMAT_R8_UINT, 1, S|C }, { VK_FORMAT_R8_SINT, 1, S|C },
  { VK_FORMAT_R8G8_UNORM, 2, S|F|C|B }, { VK_FORMAT_R8G8_SNORM, 2, S|F }, { VK_FORMAT_R8G8_UINT, 2, S|C }, { VK_FORMAT_R8G8_SINT, 2, S|C },
  { VK_FORMAT_R8G8B8A8_UNORM, 4, S|F|C|B|T }, { VK_FORMAT_R8G8B8A8_SRGB, 4, S|F|C|B }, { VK_FORMAT_R8G8B8A8_SNORM, 4, S|F|T },
  { VK_FORMAT_R8G8B8A8_UINT, 4, S|C|T }, { VK_FORMAT_R8G8B8A8_SINT, 4, S|C|T },
  { VK_FORMAT_B8G8R8A8_UNORM, 4, S|F|C|B }, { VK_FORMAT_B8G8R8A8_SRGB, 4, S|F|C|B },
  { VK_FORMAT_A8B8G8R8_UNORM_PACK32, 4, S|F|C|B|T }, { VK_FORMAT_A8B8G8R8_SRGB_PACK32, 4, S|F|C|B },
  { VK_FORMAT_A8B8G8R8_SNORM_PACK32, 4, S|F|T }, { VK_FORMAT_A8B8G8R8_UINT_PACK32, 4, S|C|T }, { VK_FORMAT_A8B8G8R8_SINT_PACK32, 4, S|C|T },
  { VK_FORMAT_A2B10G10R10_UINT_PACK32, 4, S|C },
  { VK_FORMAT_A2B10G10R10_UNORM_PACK32, 4, S|F|C|B }, { VK_FORMAT_B10G11R11_UFLOAT_PACK32, 4, S|F },
  { VK_FORMAT_E5B9G9R9_UFLOAT_PACK32, 4, S|F },
  { VK_FORMAT_R16_UINT, 2, S|C }, { VK_FORMAT_R16_SINT, 2, S|C }, { VK_FORMAT_R16_SFLOAT, 2, S|F|C|B },
  { VK_FORMAT_R16G16_UINT, 4, S|C }, { VK_FORMAT_R16G16_SINT, 4, S|C }, { VK_FORMAT_R16G16_SFLOAT, 4, S|F|C|B },
  { VK_FORMAT_R16G16B16A16_UINT, 8, S|C|T }, { VK_FORMAT_R16G16B16A16_SINT, 8, S|C|T }, { VK_FORMAT_R16G16B16A16_SFLOAT, 8, S|F|C|B|T },
  { VK_FORMAT_R32_UINT, 4, S|C|T|O }, { VK_FORMAT_R32_SINT, 4, S|C|T|O }, { VK_FORMAT_R32_SFLOAT, 4, S|C|T },
  { VK_FORMAT_R32G32_UINT, 8, S|C|T|O }, { VK_FORMAT_R32G32_SINT, 8, S|C|T|O }, { VK_FORMAT_R32G32_SFLOAT, 8, S|C|T|O },
  { VK_FORMAT_R32G32B32A32_UINT, 16, S|C|T|O }, { VK_FORMAT_R32G32B32A32_SINT, 16, S|C|T|O }, { VK_FORMAT_R32G32B32A32_SFLOAT, 16, S|C|T|O },
  { VK_FORMAT_D16_UNORM, 2, S|D }, { VK_FORMAT_X8_D24_UNORM_PACK32, 4, S|D }, { VK_FORMAT_D32_SFLOAT, 4, S|D },
  { VK_FORMAT_D24_UNORM_S8_UINT, 4, S|D }, { VK_FORMAT_D32_SFLOAT_S8_UINT, 5, S|D }, { VK_FORMAT_S8_UINT, 1, S|D },
  { VK_FORMAT_BC1_RGB_UNORM_BLOCK, 8, S|F|X }, { VK_FORMAT_BC1_RGB_SRGB_BLOCK, 8, S|F|X }, { VK_FORMAT_BC1_RGBA_UNORM_BLOCK, 8, S|F|X }, { VK_FORMAT_BC1_RGBA_SRGB_BLOCK, 8, S|F|X },
  { VK_FORMAT_BC2_UNORM_BLOCK, 16, S|F|X }, { VK_FORMAT_BC2_SRGB_BLOCK, 16, S|F|X },
  { VK_FORMAT_BC3_UNORM_BLOCK, 16, S|F|X }, { VK_FORMAT_BC3_SRGB_BLOCK, 16, S|F|X },
  { VK_FORMAT_BC4_UNORM_BLOCK, 8, S|F|X }, { VK_FORMAT_BC4_SNORM_BLOCK, 8, S|F|X }, { VK_FORMAT_BC5_UNORM_BLOCK, 16, S|F|X }, { VK_FORMAT_BC5_SNORM_BLOCK, 16, S|F|X },
  { VK_FORMAT_BC6H_UFLOAT_BLOCK, 16, S|F|X }, { VK_FORMAT_BC6H_SFLOAT_BLOCK, 16, S|F|X }, { VK_FORMAT_BC7_UNORM_BLOCK, 16, S|F|X }, { VK_FORMAT_BC7_SRGB_BLOCK, 16, S|F|X },
};

static const struct format *find(VkFormat format) {
  for (size_t i = 0; i < sizeof formats / sizeof *formats; i++)
    if (formats[i].format == format) return &formats[i];
  return 0;
}
uint32_t ovk_format_bytes(VkFormat format) {
  const struct format *f = find(format);
  return f ? f->bytes : 0;
}
int ovk_one_sample(VkFormat format) {
  const struct format *f = find(format);
  return f && (f->can & O);
}
uint32_t ovk_vertex_format_bytes(VkFormat format) {
  switch (format) {
    case VK_FORMAT_R8_UNORM: case VK_FORMAT_R8_SNORM: case VK_FORMAT_R8_UINT: case VK_FORMAT_R8_SINT: return 1;
    case VK_FORMAT_R16_UNORM: case VK_FORMAT_R16_SNORM: case VK_FORMAT_R16_UINT: case VK_FORMAT_R16_SINT: case VK_FORMAT_R16_SFLOAT: return 2;
    case VK_FORMAT_A8B8G8R8_UNORM_PACK32: case VK_FORMAT_A8B8G8R8_SNORM_PACK32: case VK_FORMAT_A8B8G8R8_UINT_PACK32: case VK_FORMAT_A8B8G8R8_SINT_PACK32: return 4;
    case VK_FORMAT_R8G8_UNORM: case VK_FORMAT_R8G8_SNORM: case VK_FORMAT_R8G8_UINT: case VK_FORMAT_R8G8_SINT: return 2;
    case VK_FORMAT_R8G8B8A8_UNORM: case VK_FORMAT_R8G8B8A8_SNORM: case VK_FORMAT_R8G8B8A8_UINT: case VK_FORMAT_R8G8B8A8_SINT:
    case VK_FORMAT_B8G8R8A8_UNORM: case VK_FORMAT_A2B10G10R10_UNORM_PACK32: case VK_FORMAT_R16G16_UNORM: case VK_FORMAT_R16G16_SNORM:
    case VK_FORMAT_R16G16_UINT: case VK_FORMAT_R16G16_SINT: case VK_FORMAT_R16G16_SFLOAT:
    case VK_FORMAT_R32_UINT: case VK_FORMAT_R32_SINT: case VK_FORMAT_R32_SFLOAT: return 4;
    case VK_FORMAT_R16G16B16A16_UNORM: case VK_FORMAT_R16G16B16A16_SNORM: case VK_FORMAT_R16G16B16A16_UINT:
    case VK_FORMAT_R16G16B16A16_SINT: case VK_FORMAT_R16G16B16A16_SFLOAT:
    case VK_FORMAT_R32G32_UINT: case VK_FORMAT_R32G32_SINT: case VK_FORMAT_R32G32_SFLOAT: return 8;
    case VK_FORMAT_R32G32B32_UINT: case VK_FORMAT_R32G32B32_SINT: case VK_FORMAT_R32G32B32_SFLOAT: return 12;
    case VK_FORMAT_R32G32B32A32_UINT: case VK_FORMAT_R32G32B32A32_SINT: case VK_FORMAT_R32G32B32A32_SFLOAT: return 16;
    default: return 0;
  }
}
VkFormatFeatureFlags ovk_format_features(uint32_t features, VkFormat format, int buffer) {
  const struct format *f = find(format);
  if (buffer) {
    VkFormatFeatureFlags out = ovk_vertex_format_bytes(format) ? VK_FORMAT_FEATURE_VERTEX_BUFFER_BIT : 0;
    if (f && (f->can & S) && !(f->can & (X | D))) out |= VK_FORMAT_FEATURE_UNIFORM_TEXEL_BUFFER_BIT;
    return out;
  }
  if (!f || ((f->can & X) && !(features & HELLO_BC))) return 0;
  /* WebGPU cannot copy 24-bit depth to a buffer: where it has 32-bit float depth with stencil, only that is offered. */
  if (format == VK_FORMAT_X8_D24_UNORM_PACK32 || (format == VK_FORMAT_D24_UNORM_S8_UINT && (features & HELLO_DEPTH32_STENCIL8))) return 0;
  if (format == VK_FORMAT_D32_SFLOAT_S8_UINT && !(features & HELLO_DEPTH32_STENCIL8)) return 0;
  VkFormatFeatureFlags out = VK_FORMAT_FEATURE_TRANSFER_SRC_BIT | VK_FORMAT_FEATURE_TRANSFER_DST_BIT;
  if (f->can & S) out |= VK_FORMAT_FEATURE_SAMPLED_IMAGE_BIT | VK_FORMAT_FEATURE_BLIT_SRC_BIT;
  if (f->can & F) out |= VK_FORMAT_FEATURE_SAMPLED_IMAGE_FILTER_LINEAR_BIT;
  if (f->can & C) out |= VK_FORMAT_FEATURE_COLOR_ATTACHMENT_BIT | VK_FORMAT_FEATURE_BLIT_DST_BIT;
  if (f->can & B) out |= VK_FORMAT_FEATURE_COLOR_ATTACHMENT_BLEND_BIT;
  if (f->can & T) out |= VK_FORMAT_FEATURE_STORAGE_IMAGE_BIT;
  if (f->can & D) out |= VK_FORMAT_FEATURE_DEPTH_STENCIL_ATTACHMENT_BIT;
  return out;
}
/* A linear image is one the program reads and writes: plain colour, and no storage. */
VkFormatFeatureFlags ovk_linear_features(uint32_t features, VkFormat format) {
  const struct format *f = find(format);
  if (!f || (f->can & (X | D))) return 0;
  return ovk_format_features(features, format, 0) & ~(VkFormatFeatureFlags)VK_FORMAT_FEATURE_STORAGE_IMAGE_BIT;
}
