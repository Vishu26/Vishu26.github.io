"""Draw the two-way granite inscription from the supplied Brookings landing photograph."""
import math
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageOps, ImageStat

ASSETS = Path(__file__).resolve().parents[1] / "assets" / "materials"
SIZE = 2048
MID = SIZE // 2
R = MID - 4
ink = (43, 46, 50, 255)
gray = (172, 178, 182, 255)
rose = (167, 133, 131, 255)
art = Image.new("RGBA", (SIZE, SIZE), rose[:3] + (0,))
draw = ImageDraw.Draw(art)


def point(x, y):
    return (round(MID + R*x), round(MID + R*y))


def polygon(points, color):
    draw.polygon([point(x, y) for x, y in points], fill=color)


def font(height):
    for name in ("/System/Library/Fonts/Supplemental/Times New Roman.ttf", "LiberationSerif-Regular.ttf", "DejaVuSerif.ttf"):
        try:
            return ImageFont.truetype(name, round(height * R))
        except OSError:
            continue
    raise RuntimeError("Install a serif TrueType font for the stone inscription")


def inscription(text, radius, sweep, size):
    face = font(size)
    widths = [face.getlength(ch) for ch in text]
    tracking = (sweep * radius * R - sum(widths)) / (len(text) - 1)
    offset = -sweep / 2
    for ch, width in zip(text, widths):
        angle = offset + width / (2 * radius * R)
        offset += (width + tracking) / (radius * R)
        if ch == " ":
            continue
        # Rotate around the baseline so each letter sits on the same arc.
        half = math.ceil(size*R*1.4)
        glyph = Image.new("RGBA", (2*half, 2*half))
        ImageDraw.Draw(glyph).text((half, half), ch, font=face, fill=ink, anchor="ms",
                                   stroke_width=max(1, round(size*R*.012)), stroke_fill=ink)
        for turn in (0, math.pi):
            a = angle + turn
            x, y = point(radius*math.sin(a), radius*math.cos(a))
            tile = glyph.rotate(math.degrees(a), Image.Resampling.BICUBIC)
            art.alpha_composite(tile, (x-half, y-half))


draw.ellipse([point(-1,-1), point(1,1)], fill=rose)
draw.ellipse([point(-.55,-.55), point(.55,.55)], fill=gray)
inscription("Danforth Campus", .904, math.radians(139), .180)
inscription("Washington University in St. Louis", .680, math.radians(157), .086)
for x in (-.657, .657):
    polygon([(x-.014,0),(x,-.012),(x+.014,0),(x,.012)], ink)

# Washington's three stars and two bars, the university book, and the St. Louis fleurs.
shield = [(-.355,-.368),(.355,-.368),(.355,.195),(.345,.225),(.315,.252),
          (0,.411),(-.315,.252),(-.345,.225),(-.355,.195)]
polygon(shield, ink)
polygon([(x*.948, y*.946) for x,y in shield], gray)
for y in (-.194, .012):
    polygon([(-.344,y),(.344,y),(.344,y+.077),(-.344,y+.077)], ink)
for x in (-.222, 0, .222):
    star=[]
    for i in range(10):
        a=-math.pi/2+i*math.pi/5
        r=.044 if i%2==0 else .019
        star.append((x+r*math.cos(a),-.277+r*math.sin(a)))
    polygon(star, ink)
for x,y in [(-.223,.184),(0,.220),(.223,.184)]:
    def petal(points):
        polygon([(x+u*.055, y+v*.064) for u,v in points], ink)
    petal([(0,-1.15),(-.24,-.83),(-.25,-.50),(-.08,.12),(0,.33),(.10,.10),(.25,-.50),(.24,-.83)])
    for side in (-1,1):
        petal([(side*u,v) for u,v in [(.06,.28),(.19,-.21),(.42,-.62),(.70,-.72),(.95,-.52),
                                     (1,-.22),(.87,.02),(.73,-.21),(.53,-.25),(.33,-.12),(.20,.28)]])
    petal([(-.41,.27),(.41,.27),(.35,.43),(.10,.46),(.26,.77),(0,1.02),(-.26,.77),(-.10,.46),(-.35,.43)])
book = [(-.175,-.161),(-.034,-.170),(0,-.149),(.032,-.170),(.175,-.161),
        (.184,.042),(.035,.038),(0,.064),(-.034,.038),(-.184,.042)]
polygon([(x*1.11,y*1.13) for x,y in book],ink)
polygon(book,gray)
for side in (-1,1):
    pages=[(.161,-.141),(.168,.021),(.035,.021),(0,.044)]
    draw.line([point(side*x,y) for x,y in pages],fill=ink,width=round(R*.007))
for i,word in enumerate(["Per","Veritatem","Vis"]):
    draw.text(point(0,-.131+.056*i),word,fill=ink,font=font(.055),anchor="mt")

# Sample the grain within one granite tile so no paving joint crosses the lettering.
art=art.resize((1024,1024),Image.Resampling.LANCZOS)
with Image.open(ASSETS/"granite-color.webp") as scan:
    w,h=scan.size
    patch=scan.convert("L").crop((w//8,h//8,7*w//8,7*h//8)).resize((256,256),Image.Resampling.LANCZOS)
mean=ImageStat.Stat(patch).mean[0]
patch=patch.point(lambda p: max(0,min(255,round(128+2.0*(p-mean)))))
grain=Image.new("L",art.size)
for j in range(4):
    row=ImageOps.flip(patch) if j%2 else patch
    for i in range(4):
        grain.paste(ImageOps.mirror(row) if i%2 else row,(i*256,j*256))
base=art.convert("RGB")
speckled=ImageChops.add(base,Image.merge("RGB",(grain,grain,grain)),offset=-128)
stone=Image.composite(speckled,base,base.getchannel("R").point(lambda v:min(255,round(1.5*v))))
stone.putalpha(art.getchannel("A"))
stone.save(ASSETS/"brookings-inlay.webp",quality=94,method=6,alpha_quality=100)
