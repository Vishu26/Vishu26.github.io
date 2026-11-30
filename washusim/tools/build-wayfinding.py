"""Render the outdoor directories and stop plates from the shipped campus geography."""
import json
import textwrap
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

assets=Path(__file__).resolve().parents[1]/'assets'
campus=json.loads((assets/'campus.json').read_text())
sites=json.loads((assets/'landscape.json').read_text())['streetSites']

def font(size,bold=False,serif=False):
    base=Path('/System/Library/Fonts/Supplemental')
    names=[base/('Georgia.ttf' if serif else 'Arial Bold.ttf' if bold else 'Arial.ttf'),
           'DejaVuSerif.ttf' if serif else 'DejaVuSans-Bold.ttf' if bold else 'DejaVuSans.ttf']
    for name in names:
        try:return ImageFont.truetype(str(name),size)
        except OSError:pass
    return ImageFont.load_default(size=size)

green='#204c48';ink='#263a39';paper='#ebe9df';red='#9e3e48';white='#f6f5ed'
atlas=Image.new('RGB',(2048,2048),'#777e78')
def directory(site):
    card=Image.new('RGB',(504,596),paper);d=ImageDraw.Draw(card)
    d.rectangle((0,0,504,87),fill=green)
    d.text((22,16),'Area map',font=font(45,serif=True),fill=white)
    d.text((23,100),site['name'],font=font(30,True),fill=ink)
    # A north-up plan, centered on this particular board and using a uniform map scale.
    cx,cz=site['p'];plan=Image.new('RGB',(460,302),'#cad5bd');p=ImageDraw.Draw(plan);scale=.86
    def xy(q):return ((q[0]-cx)*scale+230,(q[1]-cz)*scale+151)
    for k,w,line,area in campus['paths']:
        points=list(map(xy,line));color='#afb0aa' if k=='road' else '#f6f2df'
        if area:p.polygon(points,fill=color)
        else:p.line(points,fill=color,width=max(1,round(w*scale)),joint='curve')
    for b in campus['buildings']:
        p.polygon(list(map(xy,b['p'])),fill='#b39e88',outline='#877b69')
        for h in b.get('holes',[]):p.polygon(list(map(xy,h)),fill='#d9ddc7')
    landmarks=sorted((b for b in campus['buildings'] if b.get('pin') and b.get('inventory') and b.get('name')),
                     key=lambda b:(b['pin'][0]-cx)**2+(b['pin'][1]-cz)**2)
    labels=[]
    for b in landmarks:
        x,y=xy(b['pin'])
        if 15<x<445 and 15<y<286 and ((x-230)**2+(y-151)**2)>14**2 and all((x-i)**2+(y-j)**2>25**2 for i,j,_ in labels):
            labels.append((x,y,b['name']))
            p.ellipse((x-8,y-8,x+8,y+8),fill=green)
            p.text((x,y),str(len(labels)),font=font(12,True),anchor='mm',fill='white')
        if len(labels)==2:break
    p.ellipse((221,142,239,160),fill=white);p.ellipse((224,145,236,157),fill=red)
    p.polygon([(437,10),(431,31),(437,27),(443,31)],fill=ink);p.text((437,40),'N',anchor='mm',font=font(13,True),fill=ink)
    p.line((12,286,55,286),fill=ink,width=2);p.text((12,270),'50 m',font=font(12),fill=ink)
    card.paste(plan,(22,151));d.ellipse((23,476,38,491),fill=red)
    d.text((50,471),'You are here',font=font(22,True),fill=red)
    for i,(_,_,name) in enumerate(labels):d.text((23,509+24*i),f'{i+1}   {name}',font=font(18),fill=ink)
    d.line((22,565,482,565),fill='#a6ac9c');d.text((22,572),'© OpenStreetMap contributors  ·  WashU campus geography',font=font(12),fill=ink)
    return card

def bus(site):
    card=Image.new('RGB',(196,298),'#f0efdf');d=ImageDraw.Draw(card)
    navy='#234866';d.rounded_rectangle((1,1,194,296),radius=9,outline=navy,width=3)
    d.rectangle((4,5,191,55),fill=navy);d.text((98,30),'MetroBus',font=font(30,True),anchor='mm',fill='white')
    d.rounded_rectangle((66,65,130,115),radius=7,fill=navy);d.rectangle((72,71,124,95),fill='#e4e8e2')
    for x in [75,119]:d.ellipse((x-3,101,x+3,107),fill='#e4e8e2')
    d.text((98,136),'BUS STOP',font=font(25,True),fill=navy,anchor='mm')
    for i,line in enumerate(textwrap.wrap(site['name'],width=18)):
        d.text((98,169+i*21),line,font=font(18),anchor='mm',fill=ink)
    d.line((17,242,179,242),fill='#a4a99c',width=2)
    d.text((98,269),'Stop '+site['ref'],font=font(22,True),fill=navy,anchor='mm')
    return card

for i,site in enumerate(s for s in sites if s['kind']=='directory'):
    atlas.paste(directory(site),(4+i%4*512,4+i//4*604))
for i,site in enumerate(s for s in sites if s['kind']=='bus_stop'):
    atlas.paste(bus(site),(4+i%10*204,1212+i//10*308))
d=ImageDraw.Draw(atlas)
for i,(text,color) in enumerate([('BOOK RETURN',green),('MAIL','#29455b'),('Little Free Library','#425846')]):
    x=4+i*500;d.rectangle((x,1852,x+491,1943),fill=color);d.text((x+246,1898),text,anchor='mm',font=font(44,i<2,i==2),fill=white)
atlas=atlas.convert('RGBA')
d=ImageDraw.Draw(atlas)
for i,text in enumerate(['J U B E L','McKELVEY']):
    x=4+i*780;d.rectangle((x-2,1948,x+769,2044),fill=(0,0,0,0))
    d.text((x+384,1998),text,anchor='mm',font=font(57,False,i==0),fill='#e2ded1')
    d.text((x+383,1996),text,anchor='mm',font=font(57,False,i==0),fill='#454b49')
atlas.save(assets/'materials'/'wayfinding.webp',quality=92,method=6)
