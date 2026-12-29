// dial <host> <port>: connects, says a line, prints what comes back, and stays, so that a tab can be looked at.
#include <arpa/inet.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

int main (int argc, char **argv) {
  if (argc < 3) return 2;
  struct sockaddr_in to = { .sin_family = AF_INET, .sin_port = htons((unsigned short)atoi(argv[2])) };
  int fd = socket(AF_INET, SOCK_STREAM, 0);
  if (fd < 0 || inet_pton(AF_INET, argv[1], &to.sin_addr) != 1 || connect(fd, (struct sockaddr *)&to, sizeof to) != 0) {
    perror("dial: connect");
    return 1;
  }
  char answer[64] = { 0 };
  if (write(fd, "hello\n", 6) != 6 || read(fd, answer, sizeof answer - 1) <= 0) {
    perror("dial: talk");
    return 1;
  }
  answer[strcspn(answer, "\n")] = 0;
  printf("dial: answered %s\n", answer);
  fflush(stdout);
  pause();
  return 0;
}
