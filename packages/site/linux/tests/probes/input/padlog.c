/* padlog: opens /dev/input/event0..3 and js0..3 as a game does and says what each is and every event it reads. On A it
   uploads a rumble and plays it; on B it stops it. A device that goes away is said. */
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <linux/input.h>
#include <linux/joystick.h>
#include <poll.h>
#include <stdio.h>
#include <string.h>
#include <sys/ioctl.h>
#include <unistd.h>

#define BIT(a, b) ((a)[(b) / 8] >> ((b) % 8) & 1)

static void describe (int i, int fd) {
  char name[128] = "?";
  struct input_id id = { 0 };
  unsigned char keys[KEY_MAX / 8 + 1] = { 0 }, abs[ABS_MAX / 8 + 1] = { 0 }, ff[FF_MAX / 8 + 1] = { 0 };
  ioctl (fd, EVIOCGNAME (sizeof name), name);
  ioctl (fd, EVIOCGID, &id);
  ioctl (fd, EVIOCGBIT (EV_KEY, sizeof keys), keys);
  ioctl (fd, EVIOCGBIT (EV_ABS, sizeof abs), abs);
  ioctl (fd, EVIOCGBIT (EV_FF, sizeof ff), ff);
  printf ("event%d name [%s] bus %04x vendor %04x product %04x version %04x\n", i, name, id.bustype, id.vendor, id.product, id.version);
  printf ("event%d keys", i);
  for (int k = 0; k <= KEY_MAX; k++) if (BIT (keys, k)) printf (" %x", k);
  printf ("\n");
  for (int a = 0; a <= ABS_MAX; a++) if (BIT (abs, a)) {
    struct input_absinfo info;
    ioctl (fd, EVIOCGABS (a), &info);
    printf ("event%d abs %x %d %d fuzz %d flat %d\n", i, a, info.minimum, info.maximum, info.fuzz, info.flat);
  }
  printf ("event%d ff rumble %d\n", i, BIT (ff, FF_RUMBLE));
}

int main (void) {
  setvbuf (stdout, NULL, _IOLBF, 0);
  int fd[8], id = -1;
  struct pollfd p[8];
  for (int i = 0; i < 8; i++) {
    char path[32];
    snprintf (path, sizeof path, i < 4 ? "/dev/input/event%d" : "/dev/input/js%d", i % 4);
    fd[i] = -1;
    p[i] = (struct pollfd) { -1, POLLIN, 0 };
  }
  for (int turn = 0;; turn++) {
    /* A pad that comes later is found by looking again, as SDL does without udev. */
    for (int i = 0; i < 8; i++) {
      if (fd[i] >= 0) continue;
      char path[32];
      snprintf (path, sizeof path, i < 4 ? "/dev/input/event%d" : "/dev/input/js%d", i % 4);
      fd[i] = open (path, (i < 4 ? O_RDWR : O_RDONLY) | O_NONBLOCK);
      if (fd[i] < 0) { if (i == 0 && turn % 10 == 0) printf ("no %s: %s\n", path, strerror (errno)); continue; }
      p[i].fd = fd[i];
      printf ("opened %s\n", path);
      if (i < 4) describe (i, fd[i]);
      else {
        char axes = 0, buttons = 0, name[128] = "?";
        ioctl (fd[i], JSIOCGAXES, &axes);
        ioctl (fd[i], JSIOCGBUTTONS, &buttons);
        ioctl (fd[i], JSIOCGNAME (sizeof name), name);
        printf ("js%d axes %d buttons %d name [%s]\n", i - 4, axes, buttons, name);
      }
    }
    if (turn == 0 || turn == 30) {
      DIR *dir = opendir ("/dev/input");
      printf ("dir /dev/input %s", dir ? "" : strerror (errno));
      struct dirent *e;
      while (dir && (e = readdir (dir))) if (e->d_name[0] != '.') printf (" %s", e->d_name);
      printf ("\n");
      if (dir) closedir (dir);
    }
    if (turn == 0) printf ("ready\n");
    poll (p, 8, 200);
    for (int i = 0; i < 8; i++) {
      if (fd[i] < 0) continue;
      ssize_t n;
      if (i < 4) {
        struct input_event e;
        while ((n = read (fd[i], &e, sizeof e)) == sizeof e) {
          if (e.type == EV_SYN) continue;
          printf ("event%d %x %x %d\n", i, e.type, e.code, e.value);
          if (e.type == EV_KEY && e.code == BTN_A && e.value) {
            struct ff_effect effect = { .type = FF_RUMBLE, .id = -1, .replay = { 300, 0 } };
            effect.u.rumble.strong_magnitude = 0xffff;
            effect.u.rumble.weak_magnitude = 0x8000;
            int r = ioctl (fd[i], EVIOCSFF, &effect);
            id = effect.id;
            struct input_event play = { .type = EV_FF, .code = id, .value = 1 };
            printf ("rumble upload %d id %d play %d\n", r, id, (int) write (fd[i], &play, sizeof play) == (int) sizeof play);
          }
          if (e.type == EV_KEY && e.code == BTN_B && e.value && id >= 0) {
            struct input_event stop = { .type = EV_FF, .code = id, .value = 0 };
            printf ("rumble stop %d\n", (int) write (fd[i], &stop, sizeof stop) == (int) sizeof stop);
          }
        }
      } else {
        struct js_event e;
        while ((n = read (fd[i], &e, sizeof e)) == sizeof e) if (!(e.type & JS_EVENT_INIT)) printf ("js%d %x %d %d\n", i - 4, e.type, e.number, e.value);
      }
      if (n < 0 && errno != EAGAIN) {
        printf ("gone %d errno %s\n", i, errno == ENODEV ? "ENODEV" : strerror (errno));
        close (fd[i]);
        fd[i] = -1;
        p[i].fd = -1;
      }
    }
  }
}
