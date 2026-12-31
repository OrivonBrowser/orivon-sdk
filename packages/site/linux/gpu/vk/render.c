/* Render passes: each subpass is a pass of WebGPU's own. */
#include "ovk.h"
#include "command.h"

#define HEAD 7
#define PER_COLOR 8
#define TAIL 7
#define OVK_READ_ONLY 0xffffffffu /* in place of a store operation (pass.ts) */

static uint32_t id_of(struct ovk_view *v) { return v ? v->id : 0; }

/* Where an attachment is first and last used decides what a subpass loads and keeps. */
static int uses(const struct ovk_pass_sub *s, uint32_t a) {
  for (uint32_t c = 0; c < s->ncolor; c++) if (s->color[c] == a || s->resolve[c] == a) return 1;
  for (uint32_t c = 0; c < s->ninput; c++) if (s->input[c] == a) return 1;
  return s->depth == a;
}
static int used_in(const struct ovk_pass *p, uint32_t from, uint32_t to, uint32_t a) {
  for (uint32_t s = from; s < to; s++) if (uses(&p->subs[s], a)) return 1;
  return 0;
}

static void subpass(CB c) {
  const struct ovk_pass *p = c->pass;
  const struct ovk_pass_sub *s = &p->subs[c->subpass];
  uint32_t w[HEAD + 8 * PER_COLOR + TAIL] = { c->framebuffer->width, c->framebuffer->height,
    (uint32_t)c->area.offset.x, (uint32_t)c->area.offset.y, c->area.extent.width, c->area.extent.height, s->ncolor | c->framebuffer->layers << 8 };
  uint32_t *o = w + HEAD;
  for (uint32_t k = 0; k < s->ncolor; k++, o += PER_COLOR) {
    uint32_t a = s->color[k];
    if (a == VK_ATTACHMENT_UNUSED) continue;
    o[0] = id_of(c->pass_views[a]);
    ovk_linear_touch(c, c->pass_views[a]->image, 1);
    if (s->resolve[k] != VK_ATTACHMENT_UNUSED) ovk_linear_touch(c, c->pass_views[s->resolve[k]]->image, 1);
    o[1] = s->resolve[k] == VK_ATTACHMENT_UNUSED ? 0 : id_of(c->pass_views[s->resolve[k]]);
    o[2] = used_in(p, 0, c->subpass, a) ? VK_ATTACHMENT_LOAD_OP_LOAD : p->attach[a].loadOp;
    o[3] = used_in(p, c->subpass + 1, p->nsub, a) ? VK_ATTACHMENT_STORE_OP_STORE : p->attach[a].storeOp;
    if (a < c->nclears) memcpy(o + 4, &c->clears[a], 16);
  }
  uint32_t d = s->depth;
  if (d != VK_ATTACHMENT_UNUSED) {
    int before = used_in(p, 0, c->subpass, d), after = used_in(p, c->subpass + 1, p->nsub, d);
    o[0] = id_of(c->pass_views[d]);
    o[1] = before ? VK_ATTACHMENT_LOAD_OP_LOAD : p->attach[d].loadOp;
    o[2] = after ? VK_ATTACHMENT_STORE_OP_STORE : p->attach[d].storeOp;
    o[4] = before ? VK_ATTACHMENT_LOAD_OP_LOAD : p->attach[d].stencilLoadOp;
    o[5] = after ? VK_ATTACHMENT_STORE_OP_STORE : p->attach[d].stencilStoreOp;
    /* In the read-only layout the depth may be sampled while it is tested against: WebGPU is told so. */
    if (s->depth_read_only & 1) o[2] = OVK_READ_ONLY;
    if (s->depth_read_only & 2) o[5] = OVK_READ_ONLY;
    if (d < c->nclears) { o[3] = ovk_bits(c->clears[d].depthStencil.depth); o[6] = c->clears[d].depthStencil.stencil; }
  }
  ovk_cmd(c, CMD_BEGIN_RENDERING, w, HEAD + s->ncolor * PER_COLOR + TAIL);
}

OVK void VKAPI_CALL vkCmdBeginRenderPass(CB c, const VkRenderPassBeginInfo *i, VkSubpassContents contents) {
  (void)contents;
  c->pass = OVK_OBJECT(ovk_pass, i->renderPass);
  c->framebuffer = OVK_OBJECT(ovk_framebuffer, i->framebuffer);
  c->pass_views = c->framebuffer->views;
  c->subpass = 0;
  VkClearValue *clears = realloc(c->clears, (i->clearValueCount + 1) * sizeof *clears);
  if (!clears) { c->stream.failed = 1; return; }
  if (i->clearValueCount) memcpy(clears, i->pClearValues, i->clearValueCount * sizeof *clears);
  c->clears = clears;
  c->nclears = i->clearValueCount;
  c->area = i->renderArea;
  subpass(c);
}
OVK void VKAPI_CALL vkCmdNextSubpass(CB c, VkSubpassContents contents) {
  (void)contents;
  ovk_cmd(c, CMD_END_RENDERING, 0, 0);
  if (c->pass && c->subpass + 1 < c->pass->nsub) { c->subpass++; subpass(c); }
}
OVK void VKAPI_CALL vkCmdEndRenderPass(CB c) { ovk_cmd(c, CMD_END_RENDERING, 0, 0); c->pass = 0; }
OVK void VKAPI_CALL vkCmdBeginRenderPass2(CB c, const VkRenderPassBeginInfo *i, const VkSubpassBeginInfo *s) { vkCmdBeginRenderPass(c, i, s->contents); }

