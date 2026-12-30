#include <fontconfig/fontconfig.h>
#include <stdio.h>
int main(void){ FcInit(); FcFontSet*s=FcConfigGetFonts(0,FcSetSystem); for(int i=0;i<s->nfont;i++){FcChar8*f=0; FcPatternGetString(s->fonts[i],FC_FILE,0,&f); printf("%s\n",f);} printf("%d faces\n",s->nfont); return 0;}
