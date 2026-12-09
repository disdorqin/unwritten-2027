"""Additive sky link candidate: spans BOTH existing rails from above,
keeps south flight approach, old core mesh and authority unchanged."""
from sky_space_r2_common import *
from PIL import Image,ImageDraw
p=Pack('sky','core-link-r3','sky')
# E along span, N=-5 world, H=750. Actual source survey proved corridor
# from old paved ring via E40,N0 to E42,N-5; no legacy geometry removed.
H=750.;E=43.;N=-5.;rise=.18;tread=.34;steps=12;top=steps*rise
up=steps*tread;end=48.;down=end+up
near=Mesh();far=Mesh();stone=[163,158,145,255];wood=[114,102,84,255];rock=[102,120,124,255]
surfaces=[];w=3.2
for b in [near,far]:
    for k in range(steps):
        x=(k+.5)*tread;h=(k+1)*rise
        b.box([x,0,h/2],[tread,w,h],stone,obstacle=False)
    b.box([(up+end)/2,0,top-.16],[end-up,w,.32],stone,obstacle=False)
    for k in range(steps):
        x=end+(k+.5)*tread;h=(steps-k-1)*rise
        if h>0:b.box([x,0,h/2],[tread,w,h],stone,obstacle=False)
        else:b.box([x,0,-.06],[tread,w,.12],stone,obstacle=False)
    for s in [-1,1]:
        y=s*1.48
        for a,c in [([0,y,.9],[up,y,top+.9]),([up,y,top+.9],[end,y,top+.9]),([end,y,top+.9],[down,y,.9])]:
            b.beam(a,c,.11,.11,wood)
        for x in list(np.linspace(0,up,5))+list(np.linspace(up,end,23 if b is near else 9))+list(np.linspace(end,down,5)):
            h=top if up<=x<=end else min(top,max(0,top*(x/up if x<up else (down-x)/up)))
            b.box([float(x),y,h+.48],[.16,.16,.96],wood)
        # Two trusses below the deck, ending ABOVE the old and new rail
        # crossings; deeper diagonal structure only over the actual void.
        for x in range(17,39,4):
            b.beam([x,s*1.18,top-.35],[x+2,s*1.18,top-2.0],.23,.26,rock)
            b.beam([x+2,s*1.18,top-2],[x+4,s*1.18,top-.35],.23,.26,rock)
        b.beam([17,s*1.18,top-2],[41,s*1.18,top-2],.22,.24,rock)
for k in range(steps):
    x=k*tread;h=(k+1)*rise
    surfaces.append({'e':[x,x+tread],'n':[-w/2,w/2],'h':h})
surfaces.append({'e':[up,end],'n':[-w/2,w/2],'h':top})
for k in range(steps):
    x=end+k*tread;h=(steps-k-1)*rise
    surfaces.append({'e':[x,x+tread],'n':[-w/2,w/2],'h':h})
a=p.make('east-overpass',near,far,{'kind':'independent-stepped-bridge','surfaces':surfaces,'guardBoxes':near.boxes,'oldRailsRetained':True,'deckUndersideMetresAboveOldDatum':top-.32,'riseMetres':rise,'treadMetres':tread,'widthMetres':w},True,anchors=[{'id':'west-stair','position':[0,0,0]},{'id':'east-stair','position':[down,0,0]}])
p.place(a,'east-overpass',[E,N,H])
# Actual ground-street inlay on new ground; nonraised visual overlay.
b=Mesh();b.face([[0,-1.6,.012],[7,-1.6,.012],[7,1.6,.012],[0,1.6,.012]],stone)
path=p.make('east-ring-inlay',b,None,{'kind':'visual-only ground mark; terrain owns support'},False)
p.place(path,'east-ring-inlay',[E+down,N,H])
p.finish({'legacySurveyFrame':'old source x=E,z=-N,y=H-750; no changes to old geometry','sourceAnchorENH':[24,0,750],'legacyRouteENH':[[24,0,750],[40,0,750],[40,-5,750],[42,-5,750]],'bridgeStartENH':[E,N,H],'bridgeEndENH':[E+down,N,H],'newRingENH':[101,-5,H],'selection':'additive candidate with main-island-r2; neither old nor main rim removed','flightApproach':'east bridge away from south landing lane; full aircraft envelope not accepted','state':'offline physical interface candidate, host must combine independent support and old surface, old orbital authority unchanged'})
