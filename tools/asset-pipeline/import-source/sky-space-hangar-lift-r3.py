"""R3 hangar transfer: physical car and telescopic upper landing, source-local.
No changes to BSP brushes, original cargo lift, canonical ring, or runtime."""
from sky_space_r2_common import *
from PIL import Image,ImageDraw
q=BASE/'space/usstremor-v1/spatial-v1'
r=load(q/'hangar-lift-r3-b-routes.json')
survey=load(q/'hangar-lift-survey-r3-tight.json')
assert all(a['status']=='offline-actual-mesh-brush-witness' for a in r['routes'])
u=np.array(r['anchors']['lift-upper'],float);l=np.array(r['anchors']['lift-lower'],float)
top=l.copy();top[2]=0;low=l.copy();low[2]+=.12
v=u-top;length=float(np.linalg.norm(v));yaw=math.atan2(v[1],v[0])
assert any(x['upper']==u.tolist() and x['carLow']==l.tolist() for x in survey['candidates'])
p=Pack('space','hangar-lift-r3','candidate-weiyang-tremor')
floor=[126,146,158,255];steel=[65,82,96,255];trim=[199,154,68,255]
m=Mesh();rad=.59
# Single car with physical deck, guarded SE and NW portions, clear
# upper diagonal arrival and lower westward exit. Rail corners stay inside
# original surveyed 1.2m envelope.
for k in range(24):
    a=2*math.pi*k/24;b=2*math.pi*(k+1)/24
    x=[rad*math.cos(a),rad*math.sin(a)];y=[rad*math.cos(b),rad*math.sin(b)]
    m.face([[0,0,0],[*x,0],[*y,0]],floor)
    m.face([[0,0,-.12],[*y,-.12],[*x,-.12]],steel)
    m.face([[*x,-.12],[*y,-.12],[*y,0],[*x,0]],steel)
for a in [-math.pi/2,1.95]:
    # open entrance and exit directions deliberately excluded
    x,y=.49*math.cos(a),.49*math.sin(a)
    m.box([x,y,.47],[.10,.10,.94],steel)
    m.box([x,y,.92],[.16,.16,.09],trim)
car=p.make('car',m,m,{'kind':'exact-moving-platform','topHeightLocal':0,'polygonENH':[[rad*math.cos(k*math.pi/12),rad*math.sin(k*math.pi/12),0] for k in range(24)],'guardBoxes':m.boxes,'travelENH':[low.tolist(),top.tolist()],'authority':'unbound; occupant lease and travel interlock required'},True,kind='dynamic-interactive')
p.place(car,'hangar-car',low,state='candidate.tremor.hangar.car')
leaves=[]
# Three actual sliding leaves; fully deployed spans from car center to
# upper source foot. Stowed stack sits on upper side, no vertical hinge.
intervals=[(.16,1.04),(1.00,1.88),(1.84,length+.26)]
for k,(a,b) in enumerate(intervals):
    size=b-a
    m=Mesh();m.box([size/2,0,-.025],[size,1.16,.05],floor,obstacle=False)
    for s in [-1,1]:m.box([size/2,s*.54,.006],[size,.07,.012],trim,obstacle=False)
    id=p.make('leaf-'+str(k+1),m,None,{'kind':'actual-sliding-plate','localSupportPolygonENH':[[0,-.58,0],[size,-.58,0],[size,.58,0],[0,.58,0]],'heightLocal':0,'width':1.16},True,kind='dynamic-interactive')
    deployed=top+rot([a,0,.04+k*.035],yaw);stowed=top+rot([length-.16,0,.06+k*.055],yaw)
    name='upper-leaf-'+str(k+1)
    p.place(id,name,stowed,yaw,state='candidate.tremor.hangar.'+name)
    leaves.append({'id':name,'deployedENH':deployed.tolist(),'stowedENH':stowed.tolist(),'yawRadians':yaw,'length':size,'travel':'horizontal; stacked stow height +0.17m; motion not authorized'})
# Separate upper barrier: closed by default when plate unavailable.
m=Mesh();m.box([0,0,.53],[.10,1.28,1.06],steel)
for y in [-.58,.58]:m.box([0,y,.58],[.12,.12,1.16],trim)
gate=p.make('upper-barrier',m,None,{'kind':'moving-barrier','obstacles':m.boxes,'interlock':'closed unless platform at upper stop and all plates deployed'},False,kind='dynamic-interactive')
closed=top+rot([length-.26,0,0],yaw);openp=closed+rot([0,1.45,0],yaw)
p.place(gate,'upper-barrier',closed,yaw,state='candidate.tremor.hangar.barrier')
p.finish({'sourceBspSha256':r['sourceBspSha256'],'selectedSurvey':q.relative_to(ROOT).as_posix()+'/hangar-lift-survey-r3-tight.json','sourceRoutes':q.relative_to(ROOT).as_posix()+'/hangar-lift-r3-b-routes.json','routeMetres':[a['distanceMetres'] for a in r['routes']],'car':{'id':'hangar-car','lowENH':low.tolist(),'highENH':top.tolist(),'riderRadius':.28,'oneOccupantCandidate':True,'travelMetres':float(top[2]-low[2])},'upperApproachENH':u.tolist(),'lowerApproachENH':l.tolist(),'leaves':leaves,'barrier':{'closedENH':closed.tolist(),'openENH':openp.tolist(),'yawRadians':yaw,'status':'candidate clearance must pass; closed by default'},'upperBoardRouteENH':[u.tolist(),(top+rot([length-.20,0,.06],yaw)).tolist(),(top+rot([.24,0,.06],yaw)).tolist(),top.tolist()],'lowerExitRouteENH':[low.tolist(),(l+[-.68,0,0]).tolist(),(l+[-1.0,0,0]).tolist()],'interlocks':['at upper stop deploy leaves before open barrier','close barrier and stow all leaves before motion','retain passenger local car offset during travel','lower stop release only at actual support'],'selection':'REJECTED experimental interface; preserve evidence only; do not mount car, leaves, barrier or rejected hangar ramps until positive clearance and motion checks pass','runtime':'no implementation; source paths independently certified; actual new car and plate geometry to verify'})
im=Image.new('RGB',(700,450),(23,34,48));d=ImageDraw.Draw(im)
d.rectangle((150,120,540,145),fill=(110,130,146));d.rectangle((230,330,550,350),fill=(110,130,146))
d.rectangle((220,115,295,145),fill=(205,156,63));d.rectangle((220,320,295,350),outline=(205,156,63),width=3);d.line((257,150,257,320),fill=(205,156,63),width=3)
d.text((20,40),'Tremor actual source upper deck / lower hangar interface',fill='white');d.text((310,85),'Upper bridge: sliding deck leaves',fill='white');d.text((310,370),'Lower source route to hangar',fill='white')
im.save(p.src/'section-preview.png')
