#include <libsoup/soup.h>
#include <stdio.h>
int main (int argc, char **argv) {
  SoupSession *s = soup_session_new ();
  SoupMessage *m = soup_message_new ("GET", argv[1]);
  GError *e = NULL;
  GBytes *b = soup_session_send_and_read (s, m, NULL, &e);
  if (!b) { printf ("error: %s\n", e->message); return 1; }
  printf ("status %d, %zu bytes, tls %d: %.*s\n", soup_message_get_status (m), g_bytes_get_size (b),
          g_tls_backend_supports_tls (g_tls_backend_get_default ()), (int) MIN (g_bytes_get_size (b), 40), (const char *) g_bytes_get_data (b, NULL));
  return 0;
}
