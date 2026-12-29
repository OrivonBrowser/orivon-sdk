/* The ring as a memory file passed over the socket named by ORIVON_GPU. */
#define _GNU_SOURCE
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <unistd.h>
#include "ring_client.h"

static int ring_fd = -1;

int orivon_ring_link_open (struct orivon_ring_link *link, size_t bytes) {
  const char *path = getenv ("ORIVON_GPU");
  struct sockaddr_un addr = { .sun_family = AF_UNIX };
  if (!path || strlen (path) >= sizeof addr.sun_path) {
    fprintf (stderr, "orivon-gpu: ORIVON_GPU names no display, so there is no OpenGL or Vulkan\n");
    return -1;
  }
  strcpy (addr.sun_path, path);
  link->fd = socket (AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0);
  if (link->fd < 0 || connect (link->fd, (struct sockaddr *) &addr, sizeof addr) != 0) {
    fprintf (stderr, "orivon-gpu: cannot reach the display at %s\n", path);
    goto fail;
  }
  ring_fd = memfd_create ("orivon-ring", MFD_CLOEXEC);
  if (ring_fd < 0 || ftruncate (ring_fd, (off_t) bytes) != 0) goto fail;
  link->memory = mmap (NULL, bytes, PROT_READ | PROT_WRITE, MAP_SHARED, ring_fd, 0);
  if (link->memory == MAP_FAILED) goto fail;
  return 0;
fail:
  if (ring_fd >= 0) close (ring_fd);
  if (link->fd >= 0) close (link->fd);
  return -1;
}

int orivon_ring_link_send (struct orivon_ring_link *link, const char *hello) {
  char text[96];
  int n = snprintf (text, sizeof text, "%s\n", hello);
  struct iovec iov = { text, (size_t) n };
  union { struct cmsghdr head; char bytes[CMSG_SPACE (sizeof (int))]; } control = { 0 };
  struct msghdr msg = { .msg_iov = &iov, .msg_iovlen = 1, .msg_control = control.bytes, .msg_controllen = sizeof control.bytes };
  struct cmsghdr *c = CMSG_FIRSTHDR (&msg);
  c->cmsg_level = SOL_SOCKET;
  c->cmsg_type = SCM_RIGHTS;
  c->cmsg_len = CMSG_LEN (sizeof (int));
  memcpy (CMSG_DATA (c), &ring_fd, sizeof (int));
  int sent = sendmsg (link->fd, &msg, MSG_NOSIGNAL) == n;
  close (ring_fd);
  ring_fd = -1;
  return sent ? 0 : -1;
}

int orivon_ring_link_alive (struct orivon_ring_link *link) {
  struct pollfd p = { link->fd, POLLIN, 0 };
  return poll (&p, 1, 0) <= 0 || !(p.revents & (POLLHUP | POLLERR | POLLIN));
}

void orivon_ring_link_close (struct orivon_ring_link *link, size_t bytes) {
  munmap (link->memory, bytes);
  close (link->fd);
}
