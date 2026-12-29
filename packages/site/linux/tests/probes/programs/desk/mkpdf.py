import sys,zlib
pages=12; objs=[None,None,None]  # 1 catalog, 2 pages, 3 font
def add(b): objs.append(b); return len(objs)
kids=[]
for p in range(1,pages+1):
    s="BT /F1 28 Tf 60 780 Td (Page %d of %d: orivon probe) Tj ET\n"%(p,pages)
    for i in range(30): s+="BT /F1 12 Tf 60 %d Td (Line %d. The quick brown fox jumps over the lazy dog. zebra%d) Tj ET\n"%(740-i*20,i,p)
    s+="%.2f 0.3 0.8 rg 400 100 150 %d re f\n"%(p/pages,20+p*10)
    z=zlib.compress(s.encode())
    c=add(b"<< /Length %d /Filter /FlateDecode >>\nstream\n"%len(z)+z+b"\nendstream")
    kids.append(add(("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents %d 0 R >>"%c).encode()))
objs[0]=b"<< /Type /Catalog /Pages 2 0 R >>"
objs[1]=("<< /Type /Pages /Count %d /Kids [%s] >>"%(pages," ".join("%d 0 R"%k for k in kids))).encode()
objs[2]=b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
out=bytearray(b"%PDF-1.5\n"); off=[]
for i,o in enumerate(objs,1):
    off.append(len(out)); out+=b"%d 0 obj\n"%i+o+b"\nendobj\n"
x=len(out); out+=b"xref\n0 %d\n0000000000 65535 f \n"%(len(objs)+1)+b"".join(b"%010d 00000 n \n"%o for o in off)
out+=b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n"%(len(objs)+1,x)
open(sys.argv[1],'wb').write(out)
