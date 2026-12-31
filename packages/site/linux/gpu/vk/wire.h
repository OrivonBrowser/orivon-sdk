/* The records a Vulkan context puts in the ring (ui/gpu/ring.h), and the commands of a command buffer, which
 * have the same header and are read from the program's memory at vkQueueSubmit. All arguments are 32-bit
 * words; a 64-bit value is two, low first. src/display/vk/wire.ts holds the same numbers. */
#ifndef ORIVON_VK_WIRE_H
#define ORIVON_VK_WIRE_H

/* Ring records. A call (ORIVON_RECORD_SYNC, "sync" below) is answered in the ring's reply area. A frame that
 * only draws, submits, waits and presents makes no call. */
enum {
  OP_HELLO = 1,        /* sync: [physical device] -> struct orivon_vk_hello */
  OP_DEVICE,           /* sync: id, physical device -> status */
  OP_DESTROY,          /* id */
  OP_BUFFER,           /* id, size(2), usage */
  OP_IMAGE,            /* id, type, format, width, height, depth, mips, layers, samples, usage, flags */
  OP_VIEW,             /* id, image, viewType, format, aspect, baseMip, mips, baseLayer, layers, swizzle */
  OP_SAMPLER,          /* id, mag, min, mip, addressU, V, W, compare, compareOp, minLod, maxLod (floats), anisotropy */
  OP_SET_LAYOUT,       /* id, n, n * {binding, type, count, stages} */
  OP_PIPELINE_LAYOUT,  /* id, n, n * setLayout */
  OP_SHADER,           /* sync: id, address, words -> status */
  OP_GRAPHICS_PIPELINE,/* sync: see pipeline.c -> status */
  OP_COMPUTE_PIPELINE, /* sync: see pipeline.c -> status */
  OP_SET,              /* id, setLayout */
  OP_WRITE_SET,        /* set, binding, element, type, view or buffer or buffer view, sampler, offset(2), range(2) */
  OP_SUBMIT,           /* serial, nUploads, nSources, nReadbacks, nLists, then
                          nUploads * {buffer, address, offset, size}, nSources * {buffer, address},
                          nReadbacks * {buffer, address, offset, size}, nLists * {address, bytes} */
  OP_PING,             /* sync: -> 0: the display still answers */
  OP_SWAPCHAIN,        /* sync: id, format, width, height, opaque, n, n * image -> status */
  OP_PRESENT,          /* swapchain, image, frame: the frame's token is the connection and `frame` */
  OP_QUERY_POOL,       /* id, count, results (address of count * struct ovk_query_result) */
  OP_BUFFER_VIEW       /* id, buffer, format, offset(2), range(2) */
};

/* Words the display writes and the program waits on, at the end of the reply area (from the ring's base). */
#define ORIVON_VK_STATUS_AT (ORIVON_RING_REPLY_AT + ORIVON_RING_REPLY_BYTES - 64)
#define ORIVON_VK_STATUS_COMPLETED 0 /* the serial of the last submit that is done, readbacks written */
#define ORIVON_VK_STATUS_LOST 1      /* not 0: a submit failed */

/* Commands of a command buffer. The display reads them, and every address in a submit, at any time until the
 * submit's serial is completed: Vulkan asks a program to leave both alone that long. */
enum {
  CMD_BEGIN_RENDERING = 1, /* width, height, areaX, areaY, areaW, areaH, ncolor,
                              ncolor * {view, resolve, load, store, clear(4)},
                              depthView, depthLoad, depthStore, clearDepth, stencilLoad, stencilStore, clearStencil */
  CMD_END_RENDERING,
  CMD_BIND_PIPELINE,       /* bindpoint, pipeline */
  CMD_BIND_SETS,           /* bindpoint, layout, first, nsets, ndynamic, nsets * set, ndynamic * offset */
  CMD_BIND_VERTEX,         /* first, n, n * {buffer, offset(2)} */
  CMD_BIND_INDEX,          /* buffer, offset(2), type */
  CMD_VIEWPORT,            /* x, y, w, h, minDepth, maxDepth (floats) */
  CMD_SCISSOR,             /* x, y, w, h */
  CMD_BLEND_CONSTANT,      /* 4 floats */
  CMD_STENCIL_REF,         /* reference */
  CMD_PUSH,                /* offset, size, size bytes */
  CMD_DRAW,                /* vertices, instances, firstVertex, firstInstance */
  CMD_DRAW_INDEXED,        /* indices, instances, firstIndex, vertexOffset, firstInstance */
  CMD_DRAW_INDIRECT,       /* buffer, offset(2), count, stride, indexed */
  CMD_DISPATCH,            /* x, y, z */
  CMD_DISPATCH_INDIRECT,   /* buffer, offset(2) */
  CMD_COPY_BUFFER,         /* src, dst, n, n * {srcOffset(2), dstOffset(2), size(2)} */
  CMD_BUFFER_TO_IMAGE,     /* buffer, image, n, n * {offset(2), rowLength, imageHeight, aspect, mip, layer, layers, x, y, z, w, h, d} */
  CMD_IMAGE_TO_BUFFER,     /* image, buffer, n, the same regions */
  CMD_COPY_IMAGE,          /* src, dst, n, n * {smip, slayer, sx, sy, sz, dmip, dlayer, dx, dy, dz, w, h, d, layers, aspect} */
  CMD_BLIT,                /* src, dst, filter, n, n * {smip, slayer, sx0, sy0, sx1, sy1, dmip, dlayer, dx0, dy0, dx1, dy1, layers} */
  CMD_CLEAR_COLOR,         /* image, 4 words, baseMip, mips, baseLayer, layers */
  CMD_CLEAR_DEPTH,         /* image, depth, stencil, aspect, baseMip, mips, baseLayer, layers */
  CMD_FILL,                /* buffer, offset(2), size(2), word */
  CMD_UPDATE,              /* buffer, offset(2), size, size bytes */
  CMD_CLEAR_ATTACHMENTS,   /* n, n * {aspect, index, value(4)}, nrects, nrects * {x, y, w, h} */
  CMD_DEPTH_BIAS,          /* constant, clamp, slope (floats) */
  CMD_STENCIL_MASK,        /* 0 compare or 1 write, mask */
  CMD_RESOLVE,             /* src, dst, n, n * {smip, slayer, sx, sy, dmip, dlayer, dx, dy, w, h, layers} */
  CMD_BEGIN_QUERY,         /* pool, query */
  CMD_END_QUERY,           /* pool, query */
  CMD_COPY_QUERIES,        /* pool, first, n, buffer, offset(2), stride(2), flags */
  CMD_RESET_QUERIES        /* pool, first, n: they are not available until ended again */
};

/* One query's result, in the program's memory. */
struct ovk_query_result { uint32_t value[2]; uint32_t available, unused; };

/* What the display says about its adapter. */
struct orivon_vk_hello {
  uint32_t status; /* 0, or 1: no adapter */
  uint32_t features; /* HELLO_BC and so on */
  uint32_t max_image_2d, max_image_3d, max_layers;
  uint32_t max_sampled, max_samplers, max_storage_buffers, max_storage_images, max_uniform_buffers;
  uint32_t max_uniform_range, max_storage_range, max_vertex_buffers, max_buffer_mib;
  uint32_t max_vertex_attributes, max_vertex_stride, max_inter_stage, max_color_attachments;
  uint32_t max_shared_memory, max_invocations, max_size_x, max_size_y, max_size_z, max_workgroups;
  uint32_t software;
  char name[128];
  uint32_t devices;  /* physical devices there are: 1, or 2 on a computer with two cards that both draw */
  uint32_t discrete; /* this one is the card of its own */
  uint32_t subgroup_size; /* the most invocations of a subgroup, 0 with no HELLO_SUBGROUPS */
};
#define HELLO_BC 1u
#define HELLO_DEPTH32_STENCIL8 2u
#define HELLO_DEPTH_CLIP 4u
#define HELLO_INDIRECT_FIRST_INSTANCE 8u
#define HELLO_CLIP_DISTANCES 16u
#define HELLO_SUBGROUPS 32u
#endif
