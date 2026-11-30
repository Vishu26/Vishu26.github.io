"""Fit architectural roof planes against USGS classified/last returns inside current footprints.

python tools/fit-roofs.py campus.json terrain.bin roofs-output.json survey-tile1.laz survey-tile2.laz
Measurements use meters relative to 155 m NAVD88. Post-2017 construction keeps modeled roofs.
"""
import argparse,json,math
from pathlib import Path
import laspy
import numpy as np
from pyproj import Transformer
from scipy.spatial import cKDTree
from scipy.ndimage import convolve, distance_transform_edt, label
from shapely import contains_xy, get_parts, set_precision
from shapely.affinity import affine_transform
from shapely.geometry import Polygon, box, LineString
from shapely.ops import split, unary_union


def load_returns(files):
    project=Transformer.from_crs(6344,4326,always_xy=True);rows=[]
    for file in files:
        with laspy.open(file) as src:
            for pts in src.chunk_iterator(450000):
                types=np.asarray(pts.classification); valid=(types==6)|((pts.return_number==pts.number_of_returns)&~np.isin(types,[2,7,9,18]));
                lon,lat=project.transform(np.asarray(pts.x)[valid],np.asarray(pts.y)[valid]);x=(lon+90.306)*86940.646;z=(38.648-lat)*111196;keep=(x>-1100)&(x<650)&(z>-450)&(z<950)
                rows.append(np.stack((x[keep],z[keep],np.asarray(pts.z)[valid][keep]-155,types[valid][keep]),axis=1).astype('f4'))
    return np.concatenate(rows)


def fit_planes(xy,h,rng):
    X=np.c_[xy,np.ones(len(h))];remain=np.ones(len(h),bool);planes=[]
    for _ in range(14):
        chosen=np.flatnonzero(remain);sample=X[chosen];hh=h[chosen]
        if len(hh)<max(6,len(h)*.019):break
        # Horizontal deck candidates plus local triplets on observed inclined faces.
        candidates=[[0,0,z] for z in np.unique(np.round(hh*3)/3)];tree=cKDTree(sample[:,:2]);ix=rng.integers(len(hh),size=min(180,len(hh)*2));_,nn=tree.query(sample[ix,:2],k=min(16,len(hh)))
        for i,row in zip(ix,nn):
            tri=[i,*rng.choice(row[1:],size=2,replace=False)]; A=sample[tri];
            if abs(np.linalg.det(A))<1.3:continue
            c=np.linalg.solve(A,hh[tri]);
            if np.linalg.norm(c[:2])<=1.55:candidates.append(c)
        C=np.asarray(candidates);err=np.abs(np.einsum('ij,kj->ik',sample,C)-hh[:,None]);scores=np.maximum(0,1-(err/.48)**2).sum(axis=0)*(1.02-.02*np.minimum(1,np.linalg.norm(C[:,:2],axis=1)));p=C[np.argmax(scores)];matched=abs(np.einsum("ij,j->i",sample,p)-hh)<.44
        if matched.sum()<max(5,len(h)*.018):break
        if np.linalg.norm(p[:2])<.09:p=np.array([0.,0.,np.median(hh[matched])]);
        elif matched.sum()>=5:p=np.linalg.lstsq(sample[matched],hh[matched],rcond=None)[0]
        if np.linalg.norm(p[:2])>1.55:break
        planes.append(p);remain &= abs(np.einsum("ij,j->i",X,p)-h)>.53
    return np.asarray(planes) if planes else np.array([[0,0,np.median(h)]])


def parts(pg,raw,rng):
    x,z=pg.centroid.coords[0];edges=np.diff(np.asarray(pg.exterior.coords),axis=0);length=np.linalg.norm(edges,axis=1);angle=np.angle(np.sum(length**2*np.exp(4j*np.arctan2(edges[:,1],edges[:,0]))))/4
    c,s=np.cos(angle),np.sin(angle);rot=[c,s,-s,c,-c*x-s*z,s*x-c*z]; inv=[c,-s,s,c,x,z];local=affine_transform(pg,rot);u,v,e,f=local.bounds;step=1.65 if pg.area>550 else 1.15
    nx,nz=math.ceil((e-u)/step),math.ceil((f-v)/step);ii,jj=np.meshgrid(np.arange(nx),np.arange(nz));ux=u+(ii+.5)*step;vz=v+(jj+.5)*step;gx=x+c*ux-s*vz;gz=z+s*ux+c*vz;inside=contains_xy(pg,gx,gz)
    if inside.sum()<5:return []
    tree=cKDTree(raw[:,:2]);dist,ind=tree.query(np.c_[gx[inside],gz[inside]],k=min(10,len(raw)));h=np.median(raw[ind,2],axis=1);observed=dist[:,-1]<4.2
    if observed.mean()<.68:return []
    uv=np.c_[ux[inside],vz[inside]];P=fit_planes(uv[observed],h[observed],rng);pred=np.einsum('ij,kj->ik',np.c_[uv,np.ones(len(h))],P);err=np.abs(pred-h[:,None]);initial=err.argmin(axis=1);main=np.bincount(initial,minlength=len(P)).argsort()[::-1];selected=[p for p in main if (initial==p).sum()>=max(4,len(h)*.015)] or [main[0]];P=P[selected];err=err[:,selected];pred=pred[:,selected]
    def global_face(region,p):
        a,b,k=p;dx=a*c-b*s;dz=a*s+b*c
        return [(q,dx,dz,k-dx*x-dz*z) for q in get_parts(affine_transform(region,inv)) if q.geom_type=='Polygon' and q.area>.035]
    # Recover a continuous ridge analytically when two opposing roof pitches explain the building.
    if len(P)>=2 and np.dot(P[0,:2],P[1,:2])<-.06:
        gable=np.minimum(pred[:,0],pred[:,1]);score=np.abs(gable-h)
        if (score[observed]<.72).mean()>.83:
            a,b,k=P[0]-P[1];norm=math.hypot(a,b);pt=-k*np.array([a,b])/norm**2;vec=np.array([-b,a])/norm*(2*math.hypot(e-u,f-v)+5);result=[]
            for q in get_parts(split(local,LineString([pt-vec,pt+vec]))):
                uv0=np.r_[q.representative_point().coords[0],1];result+=global_face(q,P[np.argmin(P[:2]@uv0)])
            return result
    if len(P)==1:return global_face(local,P[0]);
    # Classify coherent roof sections. Unobserved edge cells inherit their nearest roof section.
    labels=np.zeros(ux.shape,int);loc=err.argmin(axis=1);kernel=np.ones((3,3));kernel[1,1]=0
    for j in range(4):
        labels.fill(-1);labels[inside]=loc
        support=np.column_stack([convolve((labels==i).astype(float),kernel,mode='constant')[inside] for i in range(len(P))]);loc=(np.minimum(err,4)*np.where(observed,1,.19)[:,None]-.22*support).argmin(axis=1)
    labels[inside]=loc;ii,jj=distance_transform_edt(~inside,return_distances=False,return_indices=True);labels=labels[ii,jj];rem=set_precision(local,.002);result=[]
    for v0 in reversed(range(1,len(P))):
        mask=labels==v0;components,n=label(mask);sizes=np.bincount(components.ravel());mask&=sizes[components]>=max(3,round(5/step**2));rects=[]
        for row in np.flatnonzero(mask.any(axis=1)):
            edges=np.flatnonzero(np.diff(np.r_[False,mask[row],False]));
            for start,end in edges.reshape(-1,2):rects.append(box(u+start*step,v+row*step,u+end*step,v+(row+1)*step))
        if not rects:continue
        region=set_precision(unary_union(rects).simplify(step*.66,preserve_topology=True),.002).intersection(rem);result.extend(global_face(region,P[v0]));rem=rem.difference(region)
    return result+global_face(rem,P[0]);

def brookings_wings(b):
    # The vaulted gateway has its own model. Clip the two measured wings at the
    # faces of that tower, retaining the long returns toward the quadrangle.
    pg=Polygon(b['p']);cs=math.cos(1.445);sn=math.sin(1.445)
    def site(x,z): return [81.4+cs*x+sn*z,-2.2-sn*x+cs*z]
    wings=[]
    for sign,label in [(-1,'South'),(1,'North')]:
        # The turret corners belong to the vaulted gate. The wings meet its
        # side walls and continue behind the round stonework at the four corners.
        mask=Polygon([site(x*sign,z) for x,z in [(6.50,-7.48),(9.55,-7.48),(9.55,-35),(80,-35),
            (80,35),(9.55,35),(9.55,7.48),(6.50,7.48)]])
        wing=pg.intersection(mask)
        wings.append({'name':'Brookings '+label+' Wing','p':np.round(wing.exterior.coords[:-1],3).tolist()})
    return wings

def studio_roof(b):
    """East End studio ranges in their building frame, from aerial outlines and
    cross sections of the 2017 returns. Heights use the campus survey datum."""
    givens=b['name']=='Givens Hall'
    ox,oz=(217.5,145.3) if givens else (341.59,162.09)
    c,s=math.cos(.1265),math.sin(.1265)
    local=affine_transform(Polygon(b['p']),[c,s,-s,c,-c*ox-s*oz,s*ox-c*oz])
    remaining=local
    features=[]
    def patch(l,r,n,h,y,slope=0,material='membrane'):
        nonlocal remaining
        rect=box(l,n,r,h);area=remaining.intersection(rect);remaining=remaining.difference(rect)
        for q in get_parts(affine_transform(area,[c,-s,s,c,ox,oz])):
            if q.geom_type!='Polygon' or q.area<.00001:continue
            dx,dz=-s*slope,c*slope
            ring=lambda r:np.round(np.asarray(r.coords[:-1]),3).tolist()
            part={'p':ring(q.exterior),'plane':[round(dx,7),round(dz,7),round(y-dx*ox-dz*oz,5)],'finish':material}
            if q.interiors:part['holes']=[ring(rr) for rr in q.interiors]
            features.append(part)
    if givens:
        ridge,peak=1.70,14.28
        patch(-23.16,23.34,-5.55,ridge,peak-.24*ridge,.24,'studioNorth')
        patch(-23.16,23.34,ridge,9.04,peak+.30*ridge,-.30,'studioMetal')
        patch(-31.0,-23.2,-1.45,5.45,11.73,material='studioMetal')
        patch(-70,-23.2,-40,40,10.84,material='studioMetal')
        patch(23.34,33.45,.72,3.00,12.67,material='studioMetal')
        patch(33.45,70,-40,40,12.66,material='studioMetal')
        patch(23.34,70,-40,40,9.72,material='studioMetal')
        patch(-70,70,-40,40,10.46)
    else:
        # Bixby's southern studio pitch backs onto a lower mechanical court.
        patch(-21.55,24.68,.52,8.18,10.95,-.30,'studioMetal')
        for l,r,n,h,y in [(-13.5,-9.7,-4.5,-1.2,9.85),(-6.2,-3.2,-7.3,-1.2,9.98),
                           (-1.7,1.2,-6.9,-1.0,9.92),(4.0,7.1,-6.3,-1.0,9.96),
                           (8.0,10.5,-6.6,-1.1,9.93),(13.1,16.9,-3.9,-.8,9.52)]:
            patch(l,r,n,h,y,material='plant')
        patch(-70,-29.60,-40,40,10.36,material='studioMetal')
        patch(-70,-21.55,-40,40,8.23)
        patch(24.68,70,-40,40,7.39)
        patch(-70,70,-40,40,7.15)
    heights=[f['plane'][0]*x+f['plane'][1]*z+f['plane'][2] for f in features for x,z in f['p']]
    b.update(facets=features,eave=round(min(heights),2),roofRise=round(max(heights)-min(heights),2))
    b.pop('roof',None)

if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__);cli.add_argument('campus',type=Path);cli.add_argument('terrain',type=Path);cli.add_argument('output',type=Path);cli.add_argument('tiles',nargs='+',type=Path);args=cli.parse_args();data=json.loads(args.campus.read_text());g=data['terrain'];dem=np.fromfile(args.terrain,'<i2').reshape(g['h'],g['w'])/100
    arr=load_returns(args.tiles);tree=cKDTree(arr[:,:2]);print('Candidate returns',len(arr),flush=True);count=0
    shells=list(data['buildings'])
    for b in data['buildings']:
        if b['name']=='Brookings Hall':
            b['wings']=brookings_wings(b);shells.extend(b['wings'])
    for i,b in enumerate(shells):
        if b['name'] in ('Givens Hall','Bixby Hall'):
            studio_roof(b);count+=1;continue
        if b['name'] in ('Graham Chapel','Brookings Hall','Olin Library') or (b.get('built') or 0)>2017 or any(n in b['name'] for n in ['Welcome Center','Kemper Art','Jubel','Weil Hall','Schnuck','McKelvey Hall']):continue
        pg=Polygon(b['p'],b.get('holes',[])).buffer(0)
        if pg.geom_type!='Polygon' or pg.area<10:continue
        u,v,e,f=pg.bounds;center=[(u+e)/2,(v+f)/2];sample=arr[tree.query_ball_point(center,math.hypot(e-u,f-v)/2+1)];sample=sample[contains_xy(pg.buffer(-.55),sample[:,0],sample[:,1])];x,z=np.array(b['p']).T;baseline=np.median(dem[np.rint((z-g['z'])/2).astype(int).clip(0,g['h']-1),np.rint((x-g['x'])/2).astype(int).clip(0,g['w']-1)]);sample=sample[(sample[:,2]>baseline+2.8)&(sample[:,2]<baseline+55)]
        if b['name'] in ('Brookings North Wing','Brookings South Wing'):
            x=sample[:,0]-81.4;z=sample[:,1]+2.2;c=math.cos(1.445);s=math.sin(1.445)
            # Trim tower returns from the roof survey before extrapolating the wing to its join.
            sample=sample[(abs(c*x-s*z)>10.0)|(abs(s*x+c*z)<4.3)]
        classified=sample[sample[:,3]==6];sample=classified if len(classified)>max(12,pg.area*.35) else sample
        if len(sample)<max(15,pg.area*.27):continue
        model=parts(pg,sample,np.random.default_rng(1024+i));facets=[];heights=[]
        for q,dx,dz,k in model:
            pts=np.asarray(q.exterior.coords);ys=pts[:,0]*dx+pts[:,1]*dz+k
            if ys.min()<baseline+2 or ys.max()>np.percentile(sample[:,2],99)+1.25:
                # An edge extrapolated far beyond its supporting returns has no reliable pitch.
                nearby=sample[contains_xy(q.buffer(.65),sample[:,0],sample[:,1]),2]
                dx=dz=0.;k=float(np.median(nearby if len(nearby)>5 else sample[:,2]));ys=np.full(len(pts),k)
            ring=lambda rr:np.round(np.asarray(rr.coords[:-1]),3).tolist();item=dict(p=ring(q.exterior),plane=[round(dx,6),round(dz,6),round(k,4)])
            if q.interiors:item['holes']=[ring(rr) for rr in q.interiors]
            facets.append(item);heights.extend(ys)
        else:
            if not facets:continue
            b['facets']=facets;b['eave']=round(min(heights)-.055,2);b['roofRise']=round(max(heights)-min(heights),2);b.pop('roof',None);count+=1
    print('Buildings with measured roof planes',count,flush=True);args.output.write_text(json.dumps(data,separators=(',',':')))
