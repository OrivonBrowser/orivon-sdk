// host: in a folder a site serves, mkdir of it says ok (Linux: File exists) and a new file in it says No such file or directory.
// Build with orivon-cc, run with --files <folder holding share/a.txt and share/sub/s>.
#include <errno.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
static void m(const char *p){errno=0;int r=mkdir(p,0755);printf("mkdir %s -> %s\n",p,r?strerror(errno):"ok");}
int main(){m("/");m("/orivon");m("/orivon/app");m("/orivon/app/share");m("/orivon/app/share/sub");m("/orivon/app/home");m("/orivon/app/home/.local");m("/orivon/app/home/.local/share");m("/tmp");return 0;}
