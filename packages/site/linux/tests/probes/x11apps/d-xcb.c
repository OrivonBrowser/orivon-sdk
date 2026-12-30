#include <xcb/xcb.h>
int main(void) { xcb_connection_t *c = xcb_connect(0, 0); int e = xcb_connection_has_error(c); xcb_disconnect(c); return e; }
