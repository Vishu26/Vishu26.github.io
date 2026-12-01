"""Pack two scales of leafy shoots from the four credited Commons photographs.

Pass the basswood, tulip poplar, black walnut and sawtooth oak originals in order.
Coordinates below are normalized to a 256-pixel square for each source image.
"""
import math
import random
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageOps, ImageStat

SIZE = 384
# Stem attachment, blade tip, traced outline, mature summer color (sRGB).
LEAVES = [
    ((121,130),(136,225),[(121,133),(128,129),(140,129),(155,135),(167,147),(175,161),(177,174),(173,187),(162,199),(150,207),(136,225),(132,214),(119,211),(104,205),(91,195),(85,182),(83,164),(89,149),(103,136),(113,131)],(92,127,52)),
    ((162,142),(57,168),[(163,141),(174,133),(181,117),(187,102),(200,96),(188,94),(183,87),(185,68),(165,78),(156,81),(140,62),(123,33),(120,49),(105,76),(109,81),(89,79),(75,84),(60,103),(71,111),(78,123),(75,131),(50,171),(64,170),(82,177),(86,181),(84,200),(90,195),(114,195),(127,187),(142,175),(152,160)],(96,134,58)),
    ((114,118),(179,170),[(115,117),(122,112),(134,113),(147,119),(160,130),(168,141),(175,156),(179,169),(168,167),(151,159),(137,151),(123,139),(117,129)],(89,126,47)),
    ((218,18),(7,246),None,(86,121,56)),
]


def blade(path, spec):
    base, tip, outline, color = spec
    photo = Image.open(path).convert('RGB').resize((256,256),Image.Resampling.LANCZOS)
    if outline:
        mask = Image.new('L',photo.size); ImageDraw.Draw(mask).polygon(outline,fill=255)
    else:
        mask=Image.new('L',photo.size)
        mask.putdata([255 if g>r*1.08 and g>b*1.04 else 0 for r,g,b in photo.getdata()])
    lum=ImageOps.grayscale(photo);mean=ImageStat.Stat(lum,mask=mask).mean[0]
    rgb=Image.merge('RGB',[lum.point(lambda a,channel=c:round(channel*max(.43,min(1.65,(a/mean)**.79)))) for c in color])
    rgb.putalpha(mask)
    dx,dy=tip[0]-base[0],tip[1]-base[1];norm=math.hypot(dx,dy);ux,uy=dx/norm,dy/norm
    step=norm/221;ax,ay=-uy*step,ux*step;bx,by=-ux*step,-uy*step
    return rgb.transform((256,256),Image.Transform.AFFINE,(ax,bx,base[0]-128*ax-235*bx,ay,by,base[1]-128*ay-235*by),Image.Resampling.BICUBIC)


def stamp(canvas,part,start,end,base_y=235/256,extent=221/256):
    # Warp the photograph about its petiole so it stays attached to the shoot.
    dx,dy=end[0]-start[0],end[1]-start[1];scale=math.hypot(dx,dy)/(part.width*extent)
    angle=math.atan2(dy,dx)+math.pi/2;co,si=math.cos(angle)/scale,math.sin(angle)/scale
    bx=part.width/2;by=part.height*base_y
    rad=math.ceil(part.width*scale*1.28);sx,sy=round(start[0])-rad,round(start[1])-rad
    x0,y0=sx-start[0],sy-start[1]
    clip=part.transform((rad*2,rad*2),Image.Transform.AFFINE,(co,si,bx+co*x0+si*y0,-si,co,by-si*x0+co*y0),Image.Resampling.BICUBIC)
    canvas.alpha_composite(clip,(sx,sy))


def shoot(part,index,compound=False):
    rng=random.Random(1103+index);image=Image.new('RGBA',(SIZE,SIZE));d=ImageDraw.Draw(image)
    count=15 if compound else 8;points=[(SIZE*(.50+.055*math.sin(i/count*3.7)),SIZE*(.98-i/count*.81)) for i in range(count+1)]
    d.line(points,fill=(104,109,57,255),width=3)
    for i,(x,y) in enumerate(points[1:],1):
        frac=i/count;side=1 if i%2 else -1;span=(.20+.11*math.sin(frac*math.pi))*(1-.34*frac)*SIZE
        tip=(x+side*span*(.80+.24*rng.random()),y-span*(.40+.41*rng.random()))
        stamp(image,part,(x,y),tip)
    return image


def branch(small,kind):
    image=Image.new('RGBA',(SIZE,SIZE));d=ImageDraw.Draw(image);start=(SIZE*.5,SIZE*.985);apex=(SIZE*.49,SIZE*.07)
    d.line([start,(SIZE*.48,SIZE*.57),apex],fill=(90,89,57,255),width=4)
    for j in range(9):
        f=(j+.7)/11;root=(SIZE*(.50-.02*math.sin(math.pi*f)),start[1]+f*(apex[1]-start[1]));sign=1 if j%2 else -1
        tip=(root[0]+sign*SIZE*(.30*(1-f)+.12),root[1]-SIZE*(.17+.12*f))
        stamp(image,small,root,tip,base_y=.98,extent=.86)
    stamp(image,small,(SIZE*.49,SIZE*.32),apex,base_y=.98,extent=.86)
    return image


if __name__=='__main__':
    atlas=Image.new('RGBA',(SIZE*4,SIZE*2))
    for i,(path,spec) in enumerate(zip(sys.argv[1:],LEAVES)):
        single=shoot(blade(path,spec),i,compound=i==2)
        atlas.paste(single,(i*SIZE,0));atlas.paste(branch(single,i),(i*SIZE,SIZE))
    folder = Path(__file__).resolve().parents[1] / 'assets' / 'materials'
    atlas.save(folder / 'arboretum-foliage.webp', quality=95, method=6)
    atlas.resize((256,128), Image.Resampling.LANCZOS).save(folder / 'arboretum-foliage-low.webp', quality=84, method=6)
