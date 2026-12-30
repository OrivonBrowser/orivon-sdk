#include <xcb/xcb_image.h>
int main(void) { xcb_connection_t *c = xcb_connect(0, 0); xcb_image_t *i = xcb_image_create_native(c, 1, 1, XCB_IMAGE_FORMAT_Z_PIXMAP, 24, 0, 0, 0);
  if (i) xcb_image_put(c, 0, 0, i, 0, 0, 0); xcb_disconnect(c); return 0; }
