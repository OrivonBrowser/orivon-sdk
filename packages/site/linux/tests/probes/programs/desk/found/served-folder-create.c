#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>
static void o(const char *p, int fl){errno=0;int f=open(p,fl,0644);printf("open %s %s -> %s\n",p,fl&O_CREAT?"w":"r",f<0?strerror(errno):"ok");if(f>=0)close(f);}
static void m(const char *p){errno=0;int r=mkdir(p,0755);printf("mkdir %s -> %s\n",p,r?strerror(errno):"ok");}
static void s(const char *p){struct stat st;errno=0;int r=stat(p,&st);printf("stat %s -> %s mode %o\n",p,r?strerror(errno):"ok",r?0:st.st_mode);}
int main(){char c[256];printf("HOME=%s cwd=%s\n",getenv("HOME"),getcwd(c,sizeof c));
o("/orivon/app/nothing",O_RDONLY);o("/orivon/app/etc/g/rc",O_RDONLY);o("/orivon/app/share/nothing",O_RDONLY);o("/orivon/app/share/a.txt",O_RDONLY);
s("/orivon/app/etc/g/rc");s("/orivon/app/home");s("/orivon/app");
o("/orivon/app/home/.config/x/rc",O_RDONLY);
m("/orivon/app/home");m("/orivon/app/home/.local");o("/orivon/app/home/f",O_CREAT|O_WRONLY);
o("/orivon/app/share/b",O_CREAT|O_WRONLY);m("/orivon/app/share/new");o("/orivon/app/top",O_CREAT|O_WRONLY);o("/orivon/app/share/a.txt",O_WRONLY);s("/orivon/app/share");return 0;}
