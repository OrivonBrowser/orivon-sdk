// What a program sees of its files when the person answers the site's question with "Close" (open.mjs --answer block).
#include <stdio.h>
#include <string.h>
#include <errno.h>
#include <stdlib.h>
static void try(const char *what,const char *path,const char *mode){FILE*f=fopen(path,mode); if(f){printf("%s %s: opened\n",what,path); fclose(f);} else printf("%s %s: %s (%d)\n",what,path,strerror(errno),errno);}
int main(void){try("read","/orivon/app/a.txt","r"); try("write",  "/orivon/app/out.txt","w"); try("tmp","/tmp/t.txt","w"); printf("HOME=%s\n",getenv("HOME")); char b[64]={0}; FILE*f=fopen("/orivon/app/a.txt","r"); if(f){fgets(b,sizeof b,f);printf("got %s",b);} fflush(stdout); return 0;}
