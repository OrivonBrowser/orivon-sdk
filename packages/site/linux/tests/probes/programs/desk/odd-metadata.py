# Writes images whose metadata Exiv2 refuses (and a few plain or broken ones), into the folder given.
import sys
from PIL import Image, PngImagePlugin

out = sys.argv[1].rstrip('/') + '/'
image = Image.new('RGB', (64, 48), (200, 30, 30))
info = PngImagePlugin.PngInfo()
info.add_itxt('XML:com.adobe.xmp', '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><broken')
image.save(out + 'badxmp.png', pnginfo=info)
image.save(out + 'badexif.png', exif=b'Exif\0\0II*\0\xff\xff\xff\x7f' + b'\x01' * 40)
image.save(out + 'badexif.jpg', exif=b'Exif\0\0MM\0*\0\0\0\x08\xff\xff' + b'\x00' * 30)
image.save(out + 'badicc.png', icc_profile=b'not a profile at all' * 10)
# The plain cases beside them.
exif = image.getexif()
exif[271] = 'Probe'
image.save(out + 'good.jpg', exif=exif)
open(out + 'empty.jpg', 'wb').close()
open(out + 'text.png', 'w').write('not a picture\n')
open(out + 'cut.jpg', 'wb').write(open(out + 'good.jpg', 'rb').read()[:40])
