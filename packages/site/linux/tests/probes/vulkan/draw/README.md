# Vulkan drawing: pipelines, passes, images, samplers

`state.c` and `tex.c` print one line a case, the pixels of a grid; Linux's lines (lavapipe) are the expectation.

```bash
eval "$(orivon-sdk linux env)"                 # the kit, with the Vulkan set
./build.sh <out> state tex                     # VKLIB=-L<prefix>/lib takes a libvulkan.a built from gpu/vk
<out>/native/state > state.linux.txt           # the judge
# run <out>/wasm/state.wasm in the tab or in Orivon, and:
./judge.py state.linux.txt <tab output.txt>    # ok <case> / not ok <case> <what was seen>
./claims.py <vulkan_core.h> <judge output>...  # claims.tsv: the list, with each line's state
```

