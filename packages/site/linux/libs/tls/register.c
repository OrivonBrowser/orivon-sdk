/* A static program loads no GIO module, so GLib's TLS would have no backend. The link wraps the one function that asks for
   it: the OpenSSL backend is registered at the first question, after GObject has started, whatever order constructors run in. */
#include <gio/gio.h>

void g_io_openssl_load (GIOModule *module);
GTlsBackend *__real_g_tls_backend_get_default (void);

GTlsBackend *
__wrap_g_tls_backend_get_default (void)
{
  static gsize registered;
  if (g_once_init_enter (&registered))
    {
      g_io_openssl_load (NULL);
      g_once_init_leave (&registered, 1);
    }
  return __real_g_tls_backend_get_default ();
}
