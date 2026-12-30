// Says whether the session bus and the sound server answer, which openDisplay's `bus` and `sound` turn off.
#include <dbus/dbus.h>
#include <pulse/simple.h>
#include <stdio.h>

int main (void) {
  setvbuf(stdout, NULL, _IONBF, 0);
  DBusError error;
  dbus_error_init(&error);
  DBusConnection *bus = dbus_bus_get(DBUS_BUS_SESSION, &error);
  printf("bus=%s\n", bus ? "yes" : "no");
  pa_sample_spec spec = { PA_SAMPLE_S16LE, 44100, 1 };
  int code = 0;
  pa_simple *sound = pa_simple_new(NULL, "probe", PA_STREAM_PLAYBACK, NULL, "probe", &spec, NULL, NULL, &code);
  printf("sound=%s\n", sound ? "yes" : "no");
  return 0;
}
