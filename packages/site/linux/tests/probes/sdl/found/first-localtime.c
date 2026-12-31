/* The first localtime() of a program, which its first line of log often asks: 27 to 37 ms in a tab, under 1 ms on Linux.
 * 9 ms are the kernel's first question to the engine for the computer's zone, 15 the zone's file being written from Intl.
 * Both can be done while the program is still being compiled: in orivon-shim's src/shim/wasix/kernel/kernel.ts, `run`,
 *   setTimeout(() => { zoneFile(machineOf(this).timeZone) }, 0)
 * With that this prints 9 to 10 ms (3 runs each). */
#include <stdio.h>
#include <time.h>
#include <stdlib.h>
#include <fcntl.h>
#include <unistd.h>
#include <sys/stat.h>
static double now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec*1e3+t.tv_nsec/1e6;}
int main(void){ double a,b; char buf[8192]; time_t t=time(0); struct tm m; struct stat s;
 a=now(); int r=stat("/usr",&s); b=now(); printf("stat /usr %d %.2f ms\n",r,b-a);
 a=now(); r=stat("/usr",&s); b=now(); printf("stat /usr again %d %.2f ms\n",r,b-a);
 a=now(); localtime_r(&t,&m); b=now(); printf("localtime_r %.2f ms %d:%d %s off %ld TZ=%s\n",b-a,m.tm_hour,m.tm_min,m.tm_zone,(long)m.tm_gmtoff,getenv("TZ"));
 a=now(); localtime_r(&t,&m); b=now(); printf("again %.2f ms\n",b-a);
 const char*f[]={"/etc/localtime","/etc/localtime","/usr/share/zoneinfo/Europe/Rome","/usr/share/zoneinfo/Europe/Rome","/etc/passwd","/nowhere/a"};
 for(int i=0;i<6;i++){ a=now(); int d=open(f[i],O_RDONLY); double o=now(); int n=d<0?-1:(int)read(d,buf,sizeof buf); b=now(); if(d>=0)close(d); printf("open %s %d %.2f read %d %.2f\n",f[i],d>=0,o-a,n,b-o);} 
 puts("bye"); return 0;}
