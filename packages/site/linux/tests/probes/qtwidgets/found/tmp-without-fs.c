// Writes below /tmp: on Linux always allowed; a site built from this program asks for no fs and is refused.
#include <stdio.h>
#include <fcntl.h>
#include <unistd.h>
#include <dirent.h>
#include <errno.h>
#include <string.h>
#include <stdlib.h>
#include <sys/stat.h>
int main(void){int m=mkdir("/tmp/rd",0700);printf("mkdir %d %s cwd-home=%s\n",m,strerror(errno),getenv("HOME"));char p[64];for(int i=0;i<5;i++){snprintf(p,sizeof p,"/tmp/rd/f%d",i);int fd=open(p,O_CREAT|O_WRONLY,0600);printf("open %d %s ",fd,fd<0?strerror(errno):"");close(fd);}
DIR*h=opendir("/tmp/rd");printf("\nopendir=%p %s\n",(void*)h,h?"":strerror(errno));struct dirent*x;int n=0;errno=0;while(h&&(x=readdir(h))){printf("%s,",x->d_name);n++;}printf(" n=%d errno=%d\n",n,errno);return 0;}
