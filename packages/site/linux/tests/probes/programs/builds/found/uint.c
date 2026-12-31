// cc -D_GNU_SOURCE -c uint.c compiles with glibc, whose <stdlib.h> brings <sys/types.h>; with the kit's musl `uint` is
// unknown (mesa-demos 9.0.0, src/vulkan/wsi/wayland.c). Until then: "-include sys/types.h" in the C flags.
#include <stdlib.h>
uint answer(void) { return 42; }
int main(void) { return answer() != 42; }
