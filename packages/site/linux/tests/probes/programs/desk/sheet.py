#!/usr/bin/env python3
# sheet out.png a.png b.png ...   : a contact sheet, 2 or 3 columns, labelled, scaled to half
import sys
from PIL import Image,ImageDraw
out,files=sys.argv[1],sys.argv[2:]
cols=2 if len(files)<5 else 3
ims=[Image.open(f).convert('RGB') for f in files]
w=max(i.width for i in ims); h=max(i.height for i in ims)
s=Image.new('RGB',(cols*(w+4),((len(ims)+cols-1)//cols)*(h+16)),'#f0f')
d=ImageDraw.Draw(s)
for k,(i,f) in enumerate(zip(ims,files)):
    x,y=(k%cols)*(w+4),(k//cols)*(h+16); d.text((x+2,y+2),f.split('/')[-1],fill='black'); s.paste(i,(x,y+14))
if s.width>1800: s=s.resize((1800,s.height*1800//s.width))
s.save(out)
