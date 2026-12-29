/* A pipeline, with the state it fixes that command buffers carry. */
struct ovk_pipeline_state {
  struct ovk_pipeline base;
  int has_viewport, has_scissor, has_blend, has_reference, has_bias, has_masks;
  VkViewport viewport;
  VkRect2D scissor;
  float blend[4], bias[3];
  uint32_t reference, masks[2];
};
