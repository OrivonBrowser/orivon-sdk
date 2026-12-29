/* Descriptor set layouts, pipeline layouts, pools and sets. */
#include "ovk.h"

#define NEW(type) struct type *self = calloc(1, sizeof *self); if (!self) return VK_ERROR_OUT_OF_HOST_MEMORY
#define SEND_DESTROY(id) do { uint32_t w = (id); ovk_send(OP_DESTROY, &w, 1); } while (0)

static int by_binding(const void *a, const void *b) {
  uint32_t x = ((const VkDescriptorSetLayoutBinding *)a)->binding, y = ((const VkDescriptorSetLayoutBinding *)b)->binding;
  return x < y ? -1 : x > y;
}
#define MAX_ELEMENTS 1024

OVK VkResult VKAPI_CALL vkCreateDescriptorSetLayout(VkDevice d, const VkDescriptorSetLayoutCreateInfo *i, const VkAllocationCallbacks *a, VkDescriptorSetLayout *out) {
  (void)d; (void)a;
  if (i->bindingCount > 256) return VK_ERROR_OUT_OF_HOST_MEMORY;
  NEW(ovk_set_layout);
  self->id = ovk_new_id();
  self->n = i->bindingCount;
  self->bindings = calloc(i->bindingCount + 1, sizeof *self->bindings);
  self->first = calloc(i->bindingCount + 1, sizeof *self->first);
  if (!self->bindings || !self->first) return VK_ERROR_OUT_OF_HOST_MEMORY;
  if (i->bindingCount) memcpy(self->bindings, i->pBindings, i->bindingCount * sizeof *self->bindings);
  qsort(self->bindings, self->n, sizeof *self->bindings, by_binding);
  uint32_t w[2 + 256 * 4] = { self->id, i->bindingCount };
  for (uint32_t k = 0; k < self->n; k++) {
    VkDescriptorSetLayoutBinding *b = &self->bindings[k];
    if (b->descriptorCount > MAX_ELEMENTS || self->total + b->descriptorCount > MAX_ELEMENTS) return VK_ERROR_OUT_OF_HOST_MEMORY;
    self->first[k] = self->total;
    self->total += b->descriptorCount;
    /* Read for sampler types alone: for another type the pointer may be anything. */
    if (b->descriptorType != VK_DESCRIPTOR_TYPE_SAMPLER && b->descriptorType != VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER) b->pImmutableSamplers = 0;
    if (b->pImmutableSamplers) {
      VkSampler *keep = malloc((b->descriptorCount + 1) * sizeof *keep);
      if (!keep) return VK_ERROR_OUT_OF_HOST_MEMORY;
      memcpy(keep, b->pImmutableSamplers, b->descriptorCount * sizeof *keep);
      b->pImmutableSamplers = keep;
    }
    w[2 + k * 4] = b->binding;
    w[3 + k * 4] = b->descriptorType;
    w[4 + k * 4] = b->descriptorCount;
    w[5 + k * 4] = b->stageFlags;
  }
  ovk_send(OP_SET_LAYOUT, w, 2 + self->n * 4);
  *out = OVK_HANDLE(VkDescriptorSetLayout, self);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroyDescriptorSetLayout(VkDevice d, VkDescriptorSetLayout layout, const VkAllocationCallbacks *a) {
  (void)d; (void)a;
  struct ovk_set_layout *l = OVK_OBJECT(ovk_set_layout, layout);
  if (!l) return;
  SEND_DESTROY(l->id);
  /* The bindings stay: sets made from it are used after it goes. */
}
OVK void VKAPI_CALL vkGetDescriptorSetLayoutSupport(VkDevice d, const VkDescriptorSetLayoutCreateInfo *i, VkDescriptorSetLayoutSupport *s) {
  (void)d;
  uint32_t total = 0;
  for (uint32_t k = 0; k < i->bindingCount; k++) total += i->pBindings[k].descriptorCount;
  s->supported = i->bindingCount <= 256 && total <= MAX_ELEMENTS;
}
OVK VkResult VKAPI_CALL vkCreatePipelineLayout(VkDevice d, const VkPipelineLayoutCreateInfo *i, const VkAllocationCallbacks *a, VkPipelineLayout *out) {
  (void)d; (void)a;
  if (i->setLayoutCount > OVK_MAX_SETS) return VK_ERROR_OUT_OF_HOST_MEMORY;
  NEW(ovk_pipeline_layout);
  self->id = ovk_new_id();
  uint32_t w[2 + OVK_MAX_SETS] = { self->id, i->setLayoutCount };
  for (uint32_t k = 0; k < i->setLayoutCount; k++)
    w[2 + k] = i->pSetLayouts[k] ? OVK_OBJECT(ovk_set_layout, i->pSetLayouts[k])->id : 0;
  ovk_send(OP_PIPELINE_LAYOUT, w, 2 + i->setLayoutCount);
  *out = OVK_HANDLE(VkPipelineLayout, self);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroyPipelineLayout(VkDevice d, VkPipelineLayout layout, const VkAllocationCallbacks *a) {
  (void)d; (void)a;
  struct ovk_pipeline_layout *l = OVK_OBJECT(ovk_pipeline_layout, layout);
  if (l) { SEND_DESTROY(l->id); free(l); }
}

OVK VkResult VKAPI_CALL vkCreateDescriptorPool(VkDevice d, const VkDescriptorPoolCreateInfo *i, const VkAllocationCallbacks *a, VkDescriptorPool *out) {
  (void)d; (void)i; (void)a;
  NEW(ovk_pool);
  *out = OVK_HANDLE(VkDescriptorPool, self);
  return VK_SUCCESS;
}
static void free_set(struct ovk_set *s) {
  SEND_DESTROY(s->id);
  free(s->entries);
  free(s);
}
OVK VkResult VKAPI_CALL vkResetDescriptorPool(VkDevice d, VkDescriptorPool pool, VkDescriptorPoolResetFlags f) {
  (void)d; (void)f;
  struct ovk_pool *p = OVK_OBJECT(ovk_pool, pool);
  for (uint32_t k = 0; k < p->sets.n; k++) free_set(p->sets.items[k]);
  ovk_clear(&p->sets);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroyDescriptorPool(VkDevice d, VkDescriptorPool pool, const VkAllocationCallbacks *a) {
  (void)a;
  if (!pool) return;
  vkResetDescriptorPool(d, pool, 0);
  free(OVK_OBJECT(ovk_pool, pool));
}
static void write_one(struct ovk_set *s, uint32_t binding, uint32_t element, VkDescriptorType type,
                      const VkDescriptorImageInfo *image, const VkDescriptorBufferInfo *buffer, const VkBufferView *texel);
/* A sampler the layout holds is in the set from the start: a program writes no sampler there. */
static void write_immutable(struct ovk_set *s) {
  const struct ovk_set_layout *l = s->layout;
  const VkDescriptorImageInfo none = { 0 };
  for (uint32_t k = 0; k < l->n; k++)
    if (l->bindings[k].descriptorType == VK_DESCRIPTOR_TYPE_SAMPLER && l->bindings[k].pImmutableSamplers)
      for (uint32_t j = 0; j < l->bindings[k].descriptorCount; j++)
        write_one(s, l->bindings[k].binding, j, VK_DESCRIPTOR_TYPE_SAMPLER, &none, 0, 0);
}
OVK VkResult VKAPI_CALL vkAllocateDescriptorSets(VkDevice d, const VkDescriptorSetAllocateInfo *i, VkDescriptorSet *out) {
  (void)d;
  struct ovk_pool *p = OVK_OBJECT(ovk_pool, i->descriptorPool);
  for (uint32_t k = 0; k < i->descriptorSetCount; k++) {
    NEW(ovk_set);
    self->id = ovk_new_id();
    self->layout = OVK_OBJECT(ovk_set_layout, i->pSetLayouts[k]);
    self->pool = p;
    self->entries = calloc(self->layout->total + 1, sizeof *self->entries);
    if (!self->entries) { free(self); return VK_ERROR_OUT_OF_HOST_MEMORY; }
    uint32_t w[2] = { self->id, self->layout->id };
    ovk_send(OP_SET, w, 2);
    ovk_add(&p->sets, self);
    write_immutable(self);
    out[k] = OVK_HANDLE(VkDescriptorSet, self);
  }
  return VK_SUCCESS;
}
OVK VkResult VKAPI_CALL vkFreeDescriptorSets(VkDevice d, VkDescriptorPool pool, uint32_t n, const VkDescriptorSet *sets) {
  (void)d;
  struct ovk_pool *p = OVK_OBJECT(ovk_pool, pool);
  for (uint32_t k = 0; k < n; k++) {
    struct ovk_set *s = OVK_OBJECT(ovk_set, sets[k]);
    if (!s) continue;
    ovk_remove(&p->sets, s);
    free_set(s);
  }
  return VK_SUCCESS;
}

static int is_buffer(VkDescriptorType t) {
  return t == VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER || t == VK_DESCRIPTOR_TYPE_STORAGE_BUFFER
      || t == VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER_DYNAMIC || t == VK_DESCRIPTOR_TYPE_STORAGE_BUFFER_DYNAMIC;
}
static int is_texel(VkDescriptorType t) {
  return t == VK_DESCRIPTOR_TYPE_UNIFORM_TEXEL_BUFFER || t == VK_DESCRIPTOR_TYPE_STORAGE_TEXEL_BUFFER;
}

/* The place of element `element` of `binding`, going on into the bindings after it as Vulkan's writes and
 * copies do. -1 past the end. `at` answers the binding's index. */
static long place(const struct ovk_set_layout *l, uint32_t binding, uint32_t element, uint32_t *at) {
  for (uint32_t k = 0; k < l->n; k++) {
    if (l->bindings[k].binding < binding) continue;
    if (l->bindings[k].binding == binding && element < l->bindings[k].descriptorCount) { *at = k; return (long)l->first[k] + element; }
    if (l->bindings[k].binding == binding) element -= l->bindings[k].descriptorCount;
    binding = l->bindings[k].binding + 1;
  }
  return -1;
}
static void send_entry(struct ovk_set *s, long e, uint32_t binding, uint32_t element) {
  uint32_t *w = s->entries[e].words;
  w[0] = s->id; w[1] = binding; w[2] = element;
  s->entries[e].written = 1;
  ovk_send(OP_WRITE_SET, w, 11);
}

/* One element of one set: `what` is an image, a buffer or a buffer view. */
static void write_one(struct ovk_set *s, uint32_t binding, uint32_t element, VkDescriptorType type,
                      const VkDescriptorImageInfo *image, const VkDescriptorBufferInfo *buffer, const VkBufferView *texel) {
  uint32_t k;
  long e = place(s->layout, binding, element, &k);
  if (e < 0) return;
  uint32_t real = s->layout->bindings[k].binding, at = (uint32_t)(e - s->layout->first[k]);
  struct ovk_set_entry *entry = &s->entries[e];
  uint32_t *w = entry->words;
  memset(entry, 0, sizeof *entry);
  w[3] = type;
  if (is_buffer(type)) {
    struct ovk_buffer *held = OVK_OBJECT(ovk_buffer, buffer->buffer);
    if (!held) return;
    entry->buffer = held;
    entry->offset = buffer->offset;
    entry->range = buffer->range == VK_WHOLE_SIZE ? held->size - buffer->offset : buffer->range;
    w[4] = held->id;
    ovk_u64(w + 6, entry->offset);
    ovk_u64(w + 8, entry->range);
  } else if (is_texel(type)) {
    struct ovk_buffer_view *view = OVK_OBJECT(ovk_buffer_view, *texel);
    if (!view) return;
    entry->buffer = view->buffer;
    entry->offset = view->offset;
    entry->range = view->range;
    w[4] = view->id;
  } else if (image) {
    if (type != VK_DESCRIPTOR_TYPE_SAMPLER && image->imageView) {
      struct ovk_view *view = OVK_OBJECT(ovk_view, image->imageView);
      w[4] = view->id;
      entry->image = view->image;
    }
    if ((type == VK_DESCRIPTOR_TYPE_SAMPLER || type == VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER)) {
      VkSampler sampler = s->layout->bindings[k].pImmutableSamplers ? s->layout->bindings[k].pImmutableSamplers[at] : image->sampler;
      if (sampler) w[5] = OVK_OBJECT(ovk_object, sampler)->id;
    }
  }
  send_entry(s, e, real, at);
}

OVK void VKAPI_CALL vkUpdateDescriptorSets(VkDevice d, uint32_t nwrites, const VkWriteDescriptorSet *writes, uint32_t ncopies, const VkCopyDescriptorSet *copies) {
  (void)d;
  for (uint32_t k = 0; k < nwrites; k++) {
    const VkWriteDescriptorSet *w = &writes[k];
    struct ovk_set *s = OVK_OBJECT(ovk_set, w->dstSet);
    for (uint32_t n = 0; n < w->descriptorCount; n++)
      write_one(s, w->dstBinding, w->dstArrayElement + n, w->descriptorType, w->pImageInfo ? &w->pImageInfo[n] : 0,
                w->pBufferInfo ? &w->pBufferInfo[n] : 0, w->pTexelBufferView ? &w->pTexelBufferView[n] : 0);
  }
  for (uint32_t k = 0; k < ncopies; k++) {
    const VkCopyDescriptorSet *c = &copies[k];
    struct ovk_set *from = OVK_OBJECT(ovk_set, c->srcSet), *to = OVK_OBJECT(ovk_set, c->dstSet);
    for (uint32_t n = 0; n < c->descriptorCount; n++) {
      uint32_t a, b;
      long s = place(from->layout, c->srcBinding, c->srcArrayElement + n, &a), t = place(to->layout, c->dstBinding, c->dstArrayElement + n, &b);
      if (s < 0 || t < 0 || !from->entries[s].written) continue;
      to->entries[t] = from->entries[s];
      send_entry(to, t, to->layout->bindings[b].binding, (uint32_t)(t - to->layout->first[b]));
    }
  }
}

/* A template is its entries, applied as writes. */
struct ovk_template { uint32_t n; VkDescriptorUpdateTemplateEntry entries[]; };
OVK VkResult VKAPI_CALL vkCreateDescriptorUpdateTemplate(VkDevice d, const VkDescriptorUpdateTemplateCreateInfo *i, const VkAllocationCallbacks *a, VkDescriptorUpdateTemplate *out) {
  (void)d; (void)a;
  if (i->descriptorUpdateEntryCount > 256) return VK_ERROR_OUT_OF_HOST_MEMORY;
  struct ovk_template *t = malloc(sizeof *t + i->descriptorUpdateEntryCount * sizeof *t->entries);
  if (!t) return VK_ERROR_OUT_OF_HOST_MEMORY;
  t->n = i->descriptorUpdateEntryCount;
  memcpy(t->entries, i->pDescriptorUpdateEntries, t->n * sizeof *t->entries);
  *out = OVK_HANDLE(VkDescriptorUpdateTemplate, t);
  return VK_SUCCESS;
}
OVK void VKAPI_CALL vkDestroyDescriptorUpdateTemplate(VkDevice d, VkDescriptorUpdateTemplate t, const VkAllocationCallbacks *a) {
  (void)d; (void)a;
  free(OVK_OBJECT(ovk_template, t));
}
OVK void VKAPI_CALL vkUpdateDescriptorSetWithTemplate(VkDevice d, VkDescriptorSet set, VkDescriptorUpdateTemplate tmpl, const void *data) {
  (void)d;
  struct ovk_set *s = OVK_OBJECT(ovk_set, set);
  struct ovk_template *t = OVK_OBJECT(ovk_template, tmpl);
  for (uint32_t k = 0; k < t->n; k++) {
    const VkDescriptorUpdateTemplateEntry *e = &t->entries[k];
    for (uint32_t n = 0; n < e->descriptorCount; n++) {
      const char *at = (const char *)data + e->offset + n * e->stride;
      write_one(s, e->dstBinding, e->dstArrayElement + n, e->descriptorType,
                is_buffer(e->descriptorType) || is_texel(e->descriptorType) ? 0 : (const void *)at,
                is_buffer(e->descriptorType) ? (const void *)at : 0, is_texel(e->descriptorType) ? (const void *)at : 0);
    }
  }
}
