// Descriptors over the bus, with libdbus: a program sends itself a memory file and a pipe, and reads both.
#define _GNU_SOURCE
#include <dbus/dbus.h>
#include <stdio.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>

static DBusConnection *bus;

static int passed(const char *what, int fd) {
  DBusError error = DBUS_ERROR_INIT;
  DBusMessage *call = dbus_message_new_method_call(dbus_bus_get_unique_name(bus), "/", "dev.orivon.Fds", "Take");
  if (!dbus_message_append_args(call, DBUS_TYPE_UNIX_FD, &fd, DBUS_TYPE_INVALID)) return 0;
  if (!dbus_connection_send(bus, call, NULL)) return 0;
  dbus_connection_flush(bus);
  dbus_message_unref(call);
  for (int tries = 0; tries < 100; tries++) {
    dbus_connection_read_write(bus, 100);
    DBusMessage *got;
    while ((got = dbus_connection_pop_message(bus))) {
      int taken = -1;
      if (dbus_message_is_method_call(got, "dev.orivon.Fds", "Take") && dbus_message_get_args(got, &error, DBUS_TYPE_UNIX_FD, &taken, DBUS_TYPE_INVALID)) {
        char text[64] = {0};
        if (lseek(taken, 0, SEEK_SET) < 0) {} // a pipe has no place
        ssize_t n = read(taken, text, sizeof text - 1);
        printf("%s: %zd %s\n", what, n, text);
        close(taken);
        dbus_message_unref(got);
        return 1;
      }
      dbus_message_unref(got);
    }
  }
  printf("%s: nothing came\n", what);
  return 0;
}

int main(void) {
  DBusError error = DBUS_ERROR_INIT;
  bus = dbus_bus_get(DBUS_BUS_SESSION, &error);
  if (!bus) { printf("no bus: %s\n", error.message); return 1; }
  printf("can pass: %d\n", dbus_connection_can_send_type(bus, DBUS_TYPE_UNIX_FD));
  int memory = memfd_create("x", MFD_CLOEXEC);
  if (memory < 0 || ftruncate(memory, 16)) return 2;
  // Filled through a mapping: of a file a program never mapped the page is told the size alone.
  char *mapped = mmap(NULL, 16, PROT_READ | PROT_WRITE, MAP_SHARED, memory, 0);
  if (mapped == MAP_FAILED) return 2;
  memcpy(mapped, "in a memory file", 16);
  int ok = passed("memory", memory);
  int ends[2];
  if (pipe(ends) || write(ends[1], "through a pipe", 14) != 14) return 3;
  close(ends[1]);
  ok = passed("pipe", ends[0]) && ok;
  return !ok;
}
