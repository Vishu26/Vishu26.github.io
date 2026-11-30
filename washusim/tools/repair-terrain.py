"""Repair short, unsupported pits in a USGS bare-earth raster while preserving mapped changes in level.

Inputs are the expanded 3DEP TIFF (meters NAVD88), campus JSON, original grid JSON and
centimeter samples, OSM protected water/rail lines, and the output centimeter raster.
"""
import argparse,json
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
from scipy import ndimage as nd


def repair(raw, protected, walk):
    # Closing a planar grade with a disk leaves its slope unchanged. Use the broader
    # support only beside a mapped walk, where a multi-meter hole is implausible.
    def close(radius):
        y,x=np.ogrid[-radius:radius+1,-radius:radius+1]
        return nd.grey_closing(raw,footprint=x*x+y*y<=radius*radius)
    support=np.maximum(close(4), np.where(walk,close(9),raw)); gap=support-raw
    seed=(gap>.67) & ~protected
    mask=nd.binary_propagation(seed,mask=(gap>.19) & ~protected)
    # Solve for grade within the flagged footprint using its intact boundary. This
    # avoids lifting the low end of a sloping street to a constant rim elevation.
    h=raw.copy();h[mask]=support[mask]
    kernel=np.array([[0,.25,0],[.25,0,.25],[0,.25,0]])
    for i in range(400):
        x=nd.convolve(h,kernel,mode='nearest');step=np.clip(x[mask],raw[mask],support[mask]+.14)
        delta=np.max(np.abs(h[mask]-step),initial=0);h[mask]=step
        if delta<.001:break
    return h

if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    for k in ('tiff','campus','core','core_bin','sensitive_features','out'):cli.add_argument(k,type=Path)
    a=cli.parse_args();data=json.loads(a.campus.read_text());g=data['terrain'];old=json.loads(a.core.read_text())['terrain'];raw=np.asarray(Image.open(a.tiff),float)-155
    assert raw.shape==(g['h'],g['w']) and np.isfinite(raw).all() and np.max(np.abs(raw))<120
    i=(old['x']-g['x'])//g['step'];j=(old['z']-g['z'])//g['step'];core=np.fromfile(a.core_bin,'<i2').reshape(old['h'],old['w'])/100
    overlap=raw[j:j+old['h'],i:i+old['w']];overlap[:]=core[:overlap.shape[0],:overlap.shape[1]]
    def pix(p):return ((p[0]-g['x'])/g['step'],(p[1]-g['z'])/g['step'])
    def masks():
        im=Image.new('L',(g['w'],g['h']));return im,ImageDraw.Draw(im)
    safe,ds=masks();paved,dw=masks()
    for line in json.loads(a.sensitive_features.read_text()):ds.line([pix(p) for p in line],fill=1,width=10)
    # The rail alignment comes to the surface in a trench east of Skinker.
    for p,q in [((302,-177),(509,-143)),((-38,-128),(7,-123)),((-2,-122),(2,-107))]:ds.line([pix(p),pix(q)],fill=1,width=8)
    for a0,b,w,n,y0,y1,r,e in data['stairs']: ds.line([pix(a0),pix(b)],fill=1,width=max(2,round((w+1)/2)))
    for garage in data['garages']:
        for gate in garage['access']:
            x,z=pix(gate['door']);ds.ellipse((x-3,z-5,x+3,z+5),fill=1)
    for kind,w,points,area in data['paths']:
        if area:dw.polygon([pix(p) for p in points],fill=1)
        else:dw.line([pix(p) for p in points],fill=1,width=max(3,round(w/2)+5))
    h=repair(raw,np.array(safe,bool),np.array(paved,bool));np.rint(h*100).astype('<i2').tofile(a.out)
    print('Terrain samples raised > 0.5 m:',int(((h-raw)>.5).sum()),'max',round((h-raw).max(),2));
    for pt in ((-144,-26),(-416,-16),(-390,-212),(354,-170),(-18,-126)):
        x,y=map(round,pix(pt));print(pt,round(raw[y,x],2),'to',round(h[y,x],2))
