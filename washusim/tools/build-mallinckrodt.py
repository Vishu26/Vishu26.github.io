"""Lettering for the Edison exterior and the Mallinckrodt Bus Plaza model."""
import math
import random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

out = Path(__file__).resolve().parents[1] / 'assets' / 'materials'
fonts = Path('/System/Library/Fonts/Supplemental')
def font(size, bold=False):
    for face in [fonts / ('Arial Bold.ttf' if bold else 'Arial.ttf'),
                 'DejaVuSans-Bold.ttf' if bold else 'DejaVuSans.ttf']:
        try:
            return ImageFont.truetype(str(face), size)
        except OSError:
            pass
    return ImageFont.load_default(size=size)

im = Image.new('RGBA', (1024, 1024))
d = ImageDraw.Draw(im)
navy, ivory, gold = '#152d48', '#f1f0e5', '#ffa841'
def line(x, y, text, size, color, bold=False, anchor='mm'):
    d.text((x, y), text, font=font(size, bold), fill=color, anchor=anchor)

# The first rectangle stays transparent around the wall-mounted lettering.
line(384, 36, 'THE MALLINCKRODT CENTER', 36, '#403932')
line(384, 147, 'edıson', 131, navy, True)
d.polygon([(362 + math.cos(i*math.pi/5-math.pi/2)*(21 if i%2==0 else 8.4),
            91 + math.sin(i*math.pi/5-math.pi/2)*(21 if i%2==0 else 8.4)) for i in range(10)], fill='#b83234')
d.rectangle((188, 200, 577, 240), fill=navy)
line(383, 221, 'T H E A T R E', 31, ivory, True)

d.rectangle((0, 256, 767, 357), fill='#202320')
line(384, 307, '1   CENTRAL WEST END', 58, gold, True)
# Perforated amber LEDs retain the lettering at close viewing distance.
for x in range(0, 768, 4):
    d.line((x, 258, x, 355), fill='#272822')
for y in range(258, 356, 4):
    d.line((0, y, 767, y), fill='#272822')
d.rectangle((0, 372, 767, 485), fill=navy)
line(384, 430, 'MetroBus', 90, ivory, True)
d.rectangle((780, 256, 1022, 494), fill='#f0eee2')
d.ellipse((800, 277, 1003, 480), fill='#b74340')
d.ellipse((812, 289, 991, 468), fill=navy)
line(900, 384, 'M', 130, ivory, True)

d.rectangle((0, 506, 495, 1019), fill='#f6f3e9')
d.rectangle((0, 506, 495, 595), fill=navy)
line(22, 549, 'MetroBus', 48, ivory, True, 'lm')
line(20, 635, 'Mallinckrodt Center', 42, navy, True, 'lm')
line(22, 686, 'Orange Street  •  Stop 14818', 25, '#384953', False, 'lm')
for j,(number,name,color) in enumerate([('1','Gold','#dbad46'),('2','Red','#b84948'),('16','City Limits','#447493')]):
    y=748+j*78
    d.rounded_rectangle((22,y-24,100,y+25), 6, fill=color)
    line(61,y,number,34,'#131e25' if j==0 else ivory,True)
    line(124,y,name,35,navy,True,'lm')
line(22, 985, 'metrostlouis.org', 25, '#384953', False, 'lm')
im.save(out / 'mallinckrodt-signs.webp', quality=96, method=6)

# Vertical form marks and aggregate give the poured theatre wall its grain.
rng=random.Random(71)
tile=Image.new('RGB',(256,256))
ribs=[rng.uniform(-9,9)-(6 if i%7<2 else 0) for i in range(256)]
tile.putdata([tuple(round(v+g) for v in (167,159,146)) for y in range(256)
              for x in range(256) for g in [ribs[x]+rng.uniform(-8,8)]])
tile.save(out / 'theatre-concrete.webp', quality=90, method=6)
