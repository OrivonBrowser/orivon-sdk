#include <stdio.h>
#include <string.h>
#include <errno.h>
#include <unistd.h>
#include <sys/ipc.h>
#include <sys/sem.h>
#include <sys/stat.h>
int main(int c,char**v){char b[512]="";ssize_t n=readlink("/proc/self/exe",b,511);printf("readlink %zd %s %s\n",n,b,n<0?strerror(errno):"");
 struct stat s;int r=stat(v[0],&s);printf("stat argv0=%s %d %s\n",v[0],r,r?strerror(errno):"");
 r=stat("/proc/self/exe",&s);printf("stat exe %d %s\n",r,r?strerror(errno):"");
 key_t k=ftok("/tmp",1);printf("ftok %d\n",(int)k);int id=semget(k,1,IPC_CREAT|0660);printf("semget %d %s\n",id,id<0?strerror(errno):"");return 0;}
