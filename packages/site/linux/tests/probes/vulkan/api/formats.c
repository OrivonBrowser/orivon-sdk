/* Every format with every feature bit claimed for buffers, linear and optimal tiling, used as that bit says.
 * Prints "val <format>.<use> <what was read>"; compare.py holds the tab's lines against Linux's. Usage:
 * formats [first [last]] */
#include "vkq.h"
#include "names.h"
#include "shaders.h"
#include "gfx.h"

#define W 8u
#define H 4u

static const char *name;
static VkFormat fmt;
static int ours;

static void val(const char *use, const void *data, size_t n, int lost) {
  printf("val %s.%s ", name, use);
  if (lost) printf("LOST");
  else for (size_t i = 0; i < n && i < 480; i++) printf("%02x", ((const uint8_t *)data)[i]);
  printf("\n");
  fflush(stdout);
}
static void floats(const char *use, const float *v, int n, int lost) {
  printf("val %s.%s ", name, use);
  if (lost) printf("LOST");
  else for (int i = 0; i < n; i++) printf("%s%.3f", i ? "," : "", v[i]);
  printf("\n");
  fflush(stdout);
}

static int is(const char *part) { return strstr(name, part) != 0; }
static int compressed(void) { return is("_BLOCK"); }
static char kind(void) { return is("UINT") && !is("SFLOAT_S8") ? 'u' : is("SINT") ? 'i' : 'f'; }
static unsigned bytes_of(VkFormat f, int stencil) {
  if (stencil) return 1;
  const char *n = 0;
  for (size_t i = 0; i < sizeof all_formats / sizeof *all_formats; i++) if (all_formats[i].format == f) n = all_formats[i].name;
  if (strstr(n, "_BLOCK")) return strstr(n, "BC1") || strstr(n, "BC4") ? 8 : 16;
  if (f == VK_FORMAT_D32_SFLOAT_S8_UINT || f == VK_FORMAT_D24_UNORM_S8_UINT || f == VK_FORMAT_X8_D24_UNORM_PACK32) return 4;
  if (strstr(n, "PACK32")) return 4;
  if (strstr(n, "PACK16")) return 2;
  unsigned bits = 0;
  for (const char *p = n; *p && *p != '_'; p++)
    if (strchr("RGBAD", *p)) bits += (unsigned)atoi(p + 1);
  return bits ? bits / 8 : 1;
}
static unsigned image_bytes(VkFormat f, unsigned w, unsigned h) {
  int bc = f >= VK_FORMAT_BC1_RGB_UNORM_BLOCK && f <= VK_FORMAT_BC7_SRGB_BLOCK;
  return (bc ? (w / 4) * (h / 4) : w * h) * bytes_of(f, 0);
}
/* Finite values of the format, from a seed. */
static void pattern(uint8_t *at, VkFormat f, unsigned n) {
  const char *nm = name;
  for (unsigned i = 0; i < n; i++) at[i] = (uint8_t)(i * 37 + 11);
  (void)f;
  if (strstr(nm, "32_SFLOAT") || strstr(nm, "32G32") || strstr(nm, "D32"))
    { if (strstr(nm, "SFLOAT")) for (unsigned i = 0; i + 4 <= n; i += 4) { float v = (float)((i / 4) % 16) / 16.0f; memcpy(at + i, &v, 4); } }
  else if (strstr(nm, "16") && strstr(nm, "SFLOAT")) for (unsigned i = 1; i < n; i += 2) at[i] = 0x3c + (i % 3);
  else if (strstr(nm, "UFLOAT") && !strstr(nm, "BLOCK")) for (unsigned i = 0; i < n; i++) at[i] &= 0x77;
}

static int alive(void) { return vkQueueWaitIdle(queue) == VK_SUCCESS; }
static void again(void) { setup(); }

static Image image_of(VkFormat f, VkImageUsageFlags usage, VkImageTiling tiling, unsigned w, unsigned h) {
  return image(f, w, h, usage | VK_IMAGE_USAGE_TRANSFER_SRC_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT, tiling);
}
static void upload(Image *i, Buf *from, VkImageAspectFlags aspect) {
  VkCommandBuffer c = begin();
  VkImageAspectFlags all = aspect_of(i->format);
  barrier(c, i->i, all, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_GENERAL);
  VkBufferImageCopy r = { .imageSubresource = { aspect, 0, 0, 1 }, .imageExtent = { i->w, i->h, 1 } };
  vkCmdCopyBufferToImage(c, from->b, i->i, VK_IMAGE_LAYOUT_GENERAL, 1, &r);
  run(c);
}
static void download(Image *i, Buf *into, VkImageAspectFlags aspect, VkImageLayout layout) {
  VkCommandBuffer c = begin();
  VkBufferImageCopy r = { .imageSubresource = { aspect, 0, 0, 1 }, .imageExtent = { i->w, i->h, 1 } };
  vkCmdCopyImageToBuffer(c, i->i, layout, into->b, 1, &r);
  run(c);
}

static void copies(void) {
  if (is("D24_UNORM") && ours) return;
  Image i = image_of(fmt, 0, VK_IMAGE_TILING_OPTIMAL, W, H);
  unsigned n = (fmt == VK_FORMAT_S8_UINT) ? W * H : image_bytes(fmt, W, H);
  VkImageAspectFlags a = aspect_of(fmt) == VK_IMAGE_ASPECT_STENCIL_BIT ? VK_IMAGE_ASPECT_STENCIL_BIT
                       : (aspect_of(fmt) & VK_IMAGE_ASPECT_DEPTH_BIT) ? VK_IMAGE_ASPECT_DEPTH_BIT : VK_IMAGE_ASPECT_COLOR_BIT;
  if (fmt == VK_FORMAT_D32_SFLOAT_S8_UINT) n = W * H * 4;
  Buf from = buffer(n, VK_BUFFER_USAGE_TRANSFER_SRC_BIT), into = buffer(n, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  pattern(from.map, fmt, n);
  upload(&i, &from, a);
  download(&i, &into, a, VK_IMAGE_LAYOUT_GENERAL);
  int lost = !alive(), same = !memcmp(from.map, into.map, n);
  val("copy", same ? "\x01" : into.map, same ? 1 : n, lost);
  if (lost) { again(); return; }
  unbuffer(&from); unbuffer(&into); unimage(&i);
}

static void sampled(VkImageTiling tiling, const char *use) {
  Image i = image_of(fmt, VK_IMAGE_USAGE_SAMPLED_BIT, tiling, W, H);
  unsigned n = fmt == VK_FORMAT_D32_SFLOAT_S8_UINT ? W * H * 4 : fmt == VK_FORMAT_S8_UINT ? W * H : image_bytes(fmt, W, H);
  Buf from = buffer(n, VK_BUFFER_USAGE_TRANSFER_SRC_BIT), out = buffer(8 * 16, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT);
  pattern(from.map, fmt, n);
  if (aspect_of(fmt) == VK_IMAGE_ASPECT_STENCIL_BIT) upload(&i, &from, VK_IMAGE_ASPECT_STENCIL_BIT);
  else upload(&i, &from, (aspect_of(fmt) & VK_IMAGE_ASPECT_DEPTH_BIT) ? VK_IMAGE_ASPECT_DEPTH_BIT : VK_IMAGE_ASPECT_COLOR_BIT);
  VkImageView v = view(&i, aspect_of(fmt) == VK_IMAGE_ASPECT_STENCIL_BIT ? VK_IMAGE_ASPECT_STENCIL_BIT : (aspect_of(fmt) & VK_IMAGE_ASPECT_DEPTH_BIT) ? VK_IMAGE_ASPECT_DEPTH_BIT : VK_IMAGE_ASPECT_COLOR_BIT);
  char k = fmt == VK_FORMAT_S8_UINT ? 'u' : kind();
  const uint32_t *code = k == 'u' ? spv_sample_u : k == 'i' ? spv_sample_i : spv_sample_f;
  size_t size = k == 'u' ? sizeof spv_sample_u : k == 'i' ? sizeof spv_sample_i : sizeof spv_sample_f;
  compute(code, size, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, v, 0, &out, VK_FILTER_NEAREST);
  int lost = !alive();
  floats(use, out.map, 32, lost);
  if (lost) { again(); return; }
  if (!strcmp(use, "sampled") && (ovk_features(fmt) & VK_FORMAT_FEATURE_SAMPLED_IMAGE_FILTER_LINEAR_BIT)) {
    compute(spv_filter, sizeof spv_filter, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, v, 0, &out, VK_FILTER_LINEAR);
    lost = !alive();
    floats("filter", out.map, 32, lost);
    if (lost) { again(); return; }
  }
  vkDestroyImageView(dev, v, 0); unbuffer(&from); unbuffer(&out); unimage(&i);
}

static void storage(void) {
  for (size_t s = 0; s < sizeof stores / sizeof *stores; s++) {
    if (stores[s].format != fmt && !(strstr(name, "A8B8G8R8") && !strncmp(stores[s].name, "R8G8B8A8", 8) && strstr(name, stores[s].name + 9))) continue;
    Image i = image_of(fmt, VK_IMAGE_USAGE_STORAGE_BIT, VK_IMAGE_TILING_OPTIMAL, 8, 1);
    Buf out = buffer(8 * 16, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT), from = buffer(image_bytes(fmt, 8, 1), VK_BUFFER_USAGE_TRANSFER_SRC_BIT);
    Buf into = buffer(from.size, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
    VkImageView v = view(&i, VK_IMAGE_ASPECT_COLOR_BIT);
    pattern(from.map, fmt, (unsigned)from.size);
    upload(&i, &from, VK_IMAGE_ASPECT_COLOR_BIT);
    compute(stores[s].load, stores[s].lsize, VK_DESCRIPTOR_TYPE_STORAGE_IMAGE, v, 0, &out, VK_FILTER_NEAREST);
    int lost = !alive();
    floats("storage-load", out.map, 32, lost);
    if (lost) { again(); return; }
    compute(stores[s].code, stores[s].size, VK_DESCRIPTOR_TYPE_STORAGE_IMAGE, v, 0, &out, VK_FILTER_NEAREST);
    download(&i, &into, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_GENERAL);
    lost = !alive();
    val("storage-store", into.map, into.size, lost);
    if (lost) again(); else { vkDestroyImageView(dev, v, 0); unbuffer(&out); unbuffer(&from); unbuffer(&into); unimage(&i); }
    return;
  }
  printf("val %s.storage NOSHADER\n", name);
}

static void attach(int blend, VkImageTiling tiling, const char *use) {
  Image i = image_of(fmt, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT, tiling, W, H);
  Buf into = buffer(image_bytes(fmt, W, H), VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  VkImageView v = view(&i, VK_IMAGE_ASPECT_COLOR_BIT);
  char k = kind();
  float c1[4] = { 0.2f, 0.4f, 0.2f, 0.2f }, c0[4] = { 0.6f, 0.2f, 1.0f, 0.2f };
  if (k != 'f') { c1[0] = 1; c1[1] = 2; c1[2] = 3; c1[3] = 1; c0[0] = 7; c0[1] = 6; c0[2] = 5; c0[3] = 1; }
  VkClearValue clear;
  if (k == 'f') memcpy(clear.color.float32, c0, 16);
  else for (int j = 0; j < 4; j++) clear.color.int32[j] = (int)c0[j];
  draw(v, fmt, i.w, i.h, k, c1, &clear, blend, 0);
  download(&i, &into, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_GENERAL);
  int lost = !alive();
  val(use, into.map, into.size, lost);
  if (lost) { again(); return; }
  vkDestroyImageView(dev, v, 0); unbuffer(&into); unimage(&i);
}

static void blits(int as_dst) {
  VkFormat other = kind() == 'f' ? VK_FORMAT_R8G8B8A8_UNORM : fmt;
  if (aspect_of(fmt) != VK_IMAGE_ASPECT_COLOR_BIT) return; /* a depth blit needs a destination of the same depth, which is not claimed */
  VkFormat sf = as_dst ? other : fmt, df = as_dst ? fmt : other;
  Image s = image_of(sf, VK_IMAGE_USAGE_SAMPLED_BIT, VK_IMAGE_TILING_OPTIMAL, W, H), d = image_of(df, 0, VK_IMAGE_TILING_OPTIMAL, 2 * W, 2 * H);
  unsigned n = image_bytes(sf, W, H), m = image_bytes(df, 2 * W, 2 * H);
  if (compressed() && !as_dst) n = image_bytes(sf, W, H);
  Buf from = buffer(n, VK_BUFFER_USAGE_TRANSFER_SRC_BIT), into = buffer(m, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  pattern(from.map, sf, n);
  upload(&s, &from, VK_IMAGE_ASPECT_COLOR_BIT);
  VkCommandBuffer c = begin();
  barrier(c, d.i, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_GENERAL);
  VkImageBlit b = { .srcSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, .srcOffsets = { { 0 }, { W, H, 1 } },
    .dstSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 }, .dstOffsets = { { 0 }, { 2 * W, 2 * H, 1 } } };
  vkCmdBlitImage(c, s.i, VK_IMAGE_LAYOUT_GENERAL, d.i, VK_IMAGE_LAYOUT_GENERAL, 1, &b, VK_FILTER_NEAREST);
  run(c);
  download(&d, &into, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_GENERAL);
  int lost = !alive();
  val(as_dst ? "blit-dst" : "blit-src", into.map, m, lost);
  if (lost) { again(); return; }
  unbuffer(&from); unbuffer(&into); unimage(&s); unimage(&d);
}

static void depth(void) {
  Image i = image_of(fmt, VK_IMAGE_USAGE_DEPTH_STENCIL_ATTACHMENT_BIT, VK_IMAGE_TILING_OPTIMAL, W, H);
  VkImageAspectFlags a = aspect_of(fmt);
  VkCommandBuffer c = begin();
  barrier(c, i.i, a, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_GENERAL);
  VkClearDepthStencilValue v = { 0.25f, 77 };
  VkImageSubresourceRange r = { a, 0, 1, 0, 1 };
  vkCmdClearDepthStencilImage(c, i.i, VK_IMAGE_LAYOUT_GENERAL, &v, 1, &r);
  run(c);
  Buf d = buffer(W * H * 4, VK_BUFFER_USAGE_TRANSFER_DST_BIT), s = buffer(W * H, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  if (a & VK_IMAGE_ASPECT_DEPTH_BIT) download(&i, &d, VK_IMAGE_ASPECT_DEPTH_BIT, VK_IMAGE_LAYOUT_GENERAL);
  if (a & VK_IMAGE_ASPECT_STENCIL_BIT) download(&i, &s, VK_IMAGE_ASPECT_STENCIL_BIT, VK_IMAGE_LAYOUT_GENERAL);
  int lost = !alive();
  val("depth", d.map, 4, lost);
  val("stencil", s.map, 4, lost);
  if (lost) { again(); return; }
  unbuffer(&d); unbuffer(&s); unimage(&i);
}

static void vertex(void) {
  unsigned n = bytes_of(fmt, 0), stride = (n + 3) & ~3u; /* the portability subset's least stride */
  Buf vb = buffer(stride * 3 + 4, VK_BUFFER_USAGE_VERTEX_BUFFER_BIT), into = buffer(16 * 16, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
  uint8_t one[32];
  pattern(one, fmt, n);
  for (int k = 0; k < 3; k++) memcpy((uint8_t *)vb.map + k * stride, one, n);
  char k = kind();
  VkFormat tf = k == 'u' ? VK_FORMAT_R32G32B32A32_UINT : k == 'i' ? VK_FORMAT_R32G32B32A32_SINT : VK_FORMAT_R32G32B32A32_SFLOAT;
  Image i = image_of(tf, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT, VK_IMAGE_TILING_OPTIMAL, 4, 4);
  VkImageView v = view(&i, VK_IMAGE_ASPECT_COLOR_BIT);
  VkClearValue clear = { 0 };
  float c1[4] = { 0 };
  struct vin in = { vb.b, fmt, stride };
  draw(v, tf, 4, 4, k, c1, &clear, 0, &in);
  download(&i, &into, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_GENERAL);
  int lost = !alive();
  val("vertex", into.map, 16, lost);
  if (lost) { again(); return; }
  vkDestroyImageView(dev, v, 0); unbuffer(&vb); unbuffer(&into); unimage(&i);
}

static void texels(void) {
  unsigned n = bytes_of(fmt, 0) * 8;
  Buf from = buffer(n, VK_BUFFER_USAGE_UNIFORM_TEXEL_BUFFER_BIT), out = buffer(8 * 16, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT);
  pattern(from.map, fmt, n);
  VkBufferViewCreateInfo bi = { .sType = VK_STRUCTURE_TYPE_BUFFER_VIEW_CREATE_INFO, .buffer = from.b, .format = fmt, .range = VK_WHOLE_SIZE };
  VkBufferView bv;
  OK(vkCreateBufferView(dev, &bi, 0, &bv));
  char k = kind();
  compute(k == 'u' ? spv_texels_u : k == 'i' ? spv_texels_i : spv_texels_f, k == 'u' ? sizeof spv_texels_u : k == 'i' ? sizeof spv_texels_i : sizeof spv_texels_f,
          VK_DESCRIPTOR_TYPE_UNIFORM_TEXEL_BUFFER, 0, bv, &out, VK_FILTER_NEAREST);
  int lost = !alive();
  floats("texels", out.map, 32, lost);
  if (lost) { again(); return; }
  vkDestroyBufferView(dev, bv, 0); unbuffer(&from); unbuffer(&out);
}

static void linear(VkFormatFeatureFlags can) {
  Image i = image_of(fmt, 0, VK_IMAGE_TILING_LINEAR, W, H);
  VkImageSubresource sub = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0 };
  VkSubresourceLayout l;
  vkGetImageSubresourceLayout(dev, i.i, &sub, &l);
  unsigned b = bytes_of(fmt, 0), n = W * H * b;
  uint8_t *map, src[W * H * 32];
  OK(vkMapMemory(dev, i.m, 0, VK_WHOLE_SIZE, 0, (void **)&map));
  pattern(src, fmt, n);
  for (unsigned y = 0; y < H; y++) memcpy(map + l.offset + y * l.rowPitch, src + y * W * b, W * b);
  if (can & VK_FORMAT_FEATURE_TRANSFER_SRC_BIT) {
    Buf into = buffer(n, VK_BUFFER_USAGE_TRANSFER_DST_BIT);
    VkCommandBuffer c = begin();
    barrier(c, i.i, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_PREINITIALIZED, VK_IMAGE_LAYOUT_GENERAL);
    run(c);
    download(&i, &into, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_GENERAL);
    int lost = !alive(), same = !memcmp(into.map, src, n);
    val("linear-src", same ? "\x01" : into.map, same ? 1 : n, lost);
    if (lost) { again(); return; }
    unbuffer(&into);
  }
  if (can & VK_FORMAT_FEATURE_TRANSFER_DST_BIT) {
    Buf from = buffer(n, VK_BUFFER_USAGE_TRANSFER_SRC_BIT);
    for (unsigned k = 0; k < n; k++) ((uint8_t *)from.map)[k] = src[n - 1 - k];
    if (is("SFLOAT") || is("UFLOAT")) memcpy(from.map, src, n);
    upload(&i, &from, VK_IMAGE_ASPECT_COLOR_BIT);
    int lost = !alive(), same = 1;
    for (unsigned y = 0; y < H; y++) same &= !memcmp(map + l.offset + y * l.rowPitch, (uint8_t *)from.map + y * W * b, W * b);
    val("linear-dst", same ? "\x01" : map, same ? 1 : n, lost);
    if (lost) { again(); return; }
    unbuffer(&from);
  }
  unimage(&i);
  if (can & VK_FORMAT_FEATURE_SAMPLED_IMAGE_BIT) sampled(VK_IMAGE_TILING_LINEAR, "linear-sampled");
  if (can & VK_FORMAT_FEATURE_COLOR_ATTACHMENT_BIT) attach(0, VK_IMAGE_TILING_LINEAR, "linear-attach");
}

int main(int argc, char **argv) {
  setup();
  ours = !strncmp(props.deviceName, "Orivon", 6);
  printf("# %s\n", props.deviceName);
  int first = argc > 1 ? atoi(argv[1]) : 0, last = argc > 2 ? atoi(argv[2]) : 100000;
  for (size_t i = 0; i < sizeof all_formats / sizeof *all_formats; i++) {
    name = all_formats[i].name;
    fmt = all_formats[i].format;
    if ((int)fmt < first || (int)fmt > last) continue;
    VkFormatProperties p;
    vkGetPhysicalDeviceFormatProperties(gpu, fmt, &p);
    printf("claim %s %x %x %x\n", name, p.bufferFeatures, p.linearTilingFeatures, p.optimalTilingFeatures);
    VkFormatFeatureFlags o = p.optimalTilingFeatures;
    if (p.bufferFeatures & VK_FORMAT_FEATURE_VERTEX_BUFFER_BIT) vertex();
    if (p.bufferFeatures & VK_FORMAT_FEATURE_UNIFORM_TEXEL_BUFFER_BIT) texels();
    if (p.bufferFeatures & (VK_FORMAT_FEATURE_STORAGE_TEXEL_BUFFER_BIT)) printf("val %s.storage-texel NOSHADER\n", name);
    if (o & (VK_FORMAT_FEATURE_TRANSFER_SRC_BIT | VK_FORMAT_FEATURE_TRANSFER_DST_BIT)) copies();
    if (o & VK_FORMAT_FEATURE_SAMPLED_IMAGE_BIT) sampled(VK_IMAGE_TILING_OPTIMAL, "sampled");
    if (o & VK_FORMAT_FEATURE_STORAGE_IMAGE_BIT) storage();
    if (o & VK_FORMAT_FEATURE_COLOR_ATTACHMENT_BIT) attach(0, VK_IMAGE_TILING_OPTIMAL, "attach");
    if (o & VK_FORMAT_FEATURE_COLOR_ATTACHMENT_BLEND_BIT) attach(1, VK_IMAGE_TILING_OPTIMAL, "blend");
    if (o & VK_FORMAT_FEATURE_BLIT_SRC_BIT) blits(0);
    if (o & VK_FORMAT_FEATURE_BLIT_DST_BIT) blits(1);
    if (o & VK_FORMAT_FEATURE_DEPTH_STENCIL_ATTACHMENT_BIT) depth();
    if (p.linearTilingFeatures) linear(p.linearTilingFeatures);
  }
  return done();
}
