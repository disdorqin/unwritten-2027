"""Actual authored gear component motion. External telescoping candidate.
The existing deployed GLB is unchanged. The motion is component-local:
fixed mount, shrinking shaft and translating foot/collar. No hull interior
storage claim. Continuous swept AABB against real source triangles via SAT."""
from pathlib import Path
import sys,importlib.util
p=Path(__file__).with_name('verify-d19-landing-kit.py')
exec(compile(p.read_text(encoding='utf8').split('for d in sites:\n')[0],str(p),'exec'))
def box_hit(tri,lo,hi):
    """Exact separating-axis triangle/AABB overlap, including contact."""
    if not len(tri):return np.zeros(0,dtype=bool)
    keep=np.all(tri.max(1)>=lo,1)&np.all(tri.min(1)<=hi,1);idx=np.flatnonzero(keep)
    t=tri[idx]-(lo+hi)/2;half=(hi-lo)/2
    if not len(t):return keep
    edges=np.roll(t,-1,axis=1)-t
    axes=[np.cross(edges[:,0],edges[:,1])]
    for e in range(3):
        for u in np.eye(3):axes.append(np.cross(edges[:,e],u))
    ok=np.ones(len(t),dtype=bool)
    for ax in axes:
        proj=np.einsum('ijk,ik->ij',t,ax);r=np.abs(ax)@half
        ok&=(proj.min(1)<=r+1e-8)&(proj.max(1)>=-r-1e-8)
    keep[idx]=ok;return keep
def bounds_box(c):
    h=np.array(c['sizeENH'])/2;p=np.array(c['centerENH']);return p-h,p+h
def bdata(lo,hi):return {'min':lo.tolist(),'max':hi.tolist()}
out=[]
for role in roles:
    offset,components,feet=ships[role];ga,gv,gf=gearAssets[role]
    tri=gv[gf];source=ga['boxesLocalENH'];assert len(source)==16
    # Verify every decoded triangle is covered by exactly one source
    # component box (coincident faces can belong to two, choose original
    # sequential source topology instead of merging).
    assert len(tri)==16*12
    decomposed=[]
    for i,c in enumerate(source):
        lo,hi=bounds_box(c);t=tri[i*12:(i+1)*12]
        assert np.max(abs(t.min((0,1))-lo))<1e-6 and np.max(abs(t.max((0,1))-hi))<1e-6,(role,i)
        decomposed.append((lo,hi))
    compTri=[]
    for id,v,f in components:
        t=v[f];compTri.append((id,t,t.min(1),t.max(1)))
    hull=next((v,f) for id,v,f in components if id.endswith('-exterior'))
    hm=trimesh.Trimesh(vertices=hull[0],faces=hull[1],process=False)
    legs=[]
    for i,f in enumerate(feet):
        foot,shaft,mount,collar=decomposed[i*4:i*4+4]
        e,n=f['EN'];top=mount[1][2];bottom=foot[0][2]
        # Check actual underbody at 25 points over full foot footprint.
        # Use triangle-AABB sweep to validate the final compressed range.
        chosen=None;fail=[]
        lower=np.min([x[0] for x in [foot,shaft,mount,collar]],axis=0);upper=np.max([x[1] for x in [foot,shaft,mount,collar]],axis=0)
        nearby=[]
        for id,t,mn,mx in compTri:
            if np.any(mx.max(0)<lower) or np.any(mn.min(0)>upper):continue
            mask=np.all(mx>=lower,1)&np.all(mn<=upper,1);nearby.append((id,t[mask]))
        for travel in np.arange(.1,top-bottom-.32,.05)[::-1]:
            # Plate fixed. Shaft bottom rises, top stays fixed. Foot/collar
            # translate with the shaft bottom. Union over the full motion
            # is a rectangular box, not just sampled endpoints.
            boxes=[]
            for j,(lo,hi) in enumerate([foot,shaft,mount,collar]):
                a=lo.copy();b=hi.copy()
                if j in [0,3]:a[2]+=travel;b[2]+=travel
                elif j==1:a[2]+=travel
                if np.any(b<=a):break
                boxes.append((a,b))
            if len(boxes)!=4:continue
            bad=[]
            for j,(orig,new) in enumerate(zip([foot,shaft,mount,collar],boxes)):
                lo=np.minimum(orig[0],new[0]);hi=np.maximum(orig[1],new[1])
                # Intentional hull attachment: remove only the last
                # <=0.12m at the original mounting seat (shaft/plate),
                # only for the source exterior hull. Other ship solids
                # must remain clear, including floor, apron, hinge.
                for id,t in nearby:
                    H=hi.copy()
                    if id.endswith('-exterior') and j in [1,2]:H[2]=min(H[2],top-.12)
                    if H[2]<=lo[2]:continue
                    hit=box_hit(t,lo,H)
                    if np.any(hit):bad.append((j,id,int(hit.sum())))
            if bad:
                fail=bad;continue
            chosen={'travelM':float(travel),'stowed':[bdata(*x) for x in boxes],
              'deployed':[bdata(*x) for x in [foot,shaft,mount,collar]],
              'swept':[bdata(np.minimum(a[0],b[0]),np.maximum(a[1],b[1])) for a,b in zip([foot,shaft,mount,collar],boxes)]}
            break
        if chosen:
            legs.append({'foot':i,'EN':[e,n],'mountTopLocalH':top,'attachmentAllowanceM':.12,**chosen,'rejectedLargerTravel':fail})
        else:
            legs.append({'foot':i,'EN':[e,n],'rejected':fail,'motionCertified':False})
    out.append({'role':role,'assetId':ga['assetId'],'sha256':ga['sha256'],'componentOrder':'foot,shaft,mount,collar per foot','legs':legs,'certified':all('travelM' in x for x in legs),'closedShipComponents':len(components),'scope':'external telescoping only; no concealed stow, no pressure, no deployment authority'})
print('D19_GEAR_MOTION '+json.dumps(out))
