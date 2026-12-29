/* What the flooding programs share: a repeatable random source, a socket that passes files, and memory files that are
   written, shrunk and unmapped while the server reads them. */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/un.h>
#include <unistd.h>

static uint32_t seed_state = 1;
static void reseed (uint32_t seed) { seed_state = seed * 2654435761u; if (!seed_state) seed_state = 1; }
static uint32_t below (uint32_t n) { uint32_t x = seed_state; x ^= x << 13; x ^= x >> 17; x ^= x << 5; seed_state = x; return n ? x % n : 0; }
static int chance (int percent) { return below (100) < (uint32_t) percent; }
static uint32_t word (void) {
  static const uint32_t edges[] = { 0, 1, 0x7fffffff, 0x80000000u, 0xffffffffu, 0xfffffffdu, 0xff000000u, 65536, 16384, 16385 };
  static const uint32_t small[] = { 2, 8, 65, 1025 };
  if (chance (70)) return below (small[below (4)]);
  if (chance (10)) return below (0x7fffffff);
  return edges[below (10)];
}

static int dial (const char *path) {
  struct sockaddr_un a = { .sun_family = AF_UNIX };
  snprintf (a.sun_path, sizeof a.sun_path, "%s", path);
  int fd = socket (AF_UNIX, SOCK_STREAM, 0);
  if (fd < 0 || connect (fd, (struct sockaddr *) &a, sizeof a) < 0) { if (fd >= 0) close (fd); return -1; }
  return fd;
}
static const char *runtime_path (const char *name) {
  static char path[200];
  const char *dir = getenv ("XDG_RUNTIME_DIR");
  snprintf (path, sizeof path, "%s/%s", dir ? dir : "/run/user/1000", name);
  return path;
}

/* Sends without waiting long: a server that stops reading must not stop the flood. */
static int put (int fd, const void *data, size_t size, const int *files, int count) {
  struct iovec iov = { (void *) data, size };
  union { struct cmsghdr h; char room[CMSG_SPACE (sizeof (int) * 16)]; } ctl;
  struct msghdr m = { .msg_iov = &iov, .msg_iovlen = 1 };
  if (count) {
    m.msg_control = ctl.room; m.msg_controllen = CMSG_SPACE (sizeof (int) * count);
    struct cmsghdr *c = CMSG_FIRSTHDR (&m);
    c->cmsg_level = SOL_SOCKET; c->cmsg_type = SCM_RIGHTS; c->cmsg_len = CMSG_LEN (sizeof (int) * count);
    memcpy (CMSG_DATA (c), files, sizeof (int) * count);
  }
  struct pollfd p = { fd, POLLOUT, 0 };
  if (poll (&p, 1, 1000) <= 0) return -1;
  return (int) sendmsg (fd, &m, MSG_NOSIGNAL | MSG_DONTWAIT);
}
/* Takes what has come, and closes any descriptor that came with it. */
static int take (int fd, void *data, size_t size, int wait_ms) {
  struct pollfd p = { fd, POLLIN, 0 };
  if (poll (&p, 1, wait_ms) <= 0) return 0;
  struct iovec iov = { data, size };
  union { struct cmsghdr h; char room[CMSG_SPACE (sizeof (int) * 16)]; } ctl;
  struct msghdr m = { .msg_iov = &iov, .msg_iovlen = 1, .msg_control = ctl.room, .msg_controllen = sizeof ctl.room };
  int n = (int) recvmsg (fd, &m, MSG_DONTWAIT);
  if (n <= 0) return -1;
  for (struct cmsghdr *c = CMSG_FIRSTHDR (&m); c; c = CMSG_NXTHDR (&m, c)) {
    if (c->cmsg_level != SOL_SOCKET || c->cmsg_type != SCM_RIGHTS) continue;
    int got = (int) ((c->cmsg_len - CMSG_LEN (0)) / sizeof (int));
    for (int i = 0; i < got; i++) close (((int *) CMSG_DATA (c))[i]);
  }
  return n;
}
