"""Second art pass on the visibly empty trading district.
Actual stone arcade, market stalls, fountain and ceiling rock silhouette.
Keep original house approaches, east exit, support and existing door state."""
from pathlib import Path
import importlib.util,math
s=importlib.util.spec_from_file_location('art',Path(__file__).with_name('underground-r5-art.py'));A=importlib.util.module_from_spec(s);s.loader.exec_module(A)
Q,R,F,B,C,G=A.Q,A.R,A.F,A.B,A.C,A.G
def market():
    m=Q.model_from('r5-city-west-trade');m.name='r5b-city-west-trade'
    m.extra.update(r5Previous='r3-city-west-trade',visualRevision=2,previousArt='r5-city-west-trade',authority='unbound')
    # Northern public promenade lies strictly between existing houses.
    for n in (32.,40.):
        G.arch(m,'market-vault',24,n,0,4.4,3.15,.7,.78,17,'stone')
        for e in (19.25,28.75):
            m.box('arch-bases','stone',e,n,.30,1.15,1.15,.60,'blocker')
            m.box('arch-capitals','stone',e,n,3.06,1.0,.99,.24,'blocker')
            m.lamp('market-lamps',e,n-0.45,2.55)
    # Stone cornice, cloth-shaded merchandise, individually furnished
    # stalls. No interactive inventory or artificial quest resources.
    for e in (15.8,32.2):
        for n in (33.8,41.2):
            B.table(m,'merchant-tables',e,n,0,2.6,1.40)
            for x in (e-1.24,e+1.24):
                for y in (n-.64,n+.64):m.box('merchant-posts','wood',x,y,1.38,.14,.14,2.76,'blocker')
            for x in (e-1.0,e,e+1.0):
                m.box('merchant-awning','cloth',x,n,2.72,.98,1.72,.12,'blocker')
                m.box('merchant-goods','wood',x,n,.98,.53,.62,.23,'blocker')
            R.attach(m,'merchant-props','Prop_Mine_OrePile',e,n+1.12,0,0,(.56,.56,.5),tag='display-only')
            m.lamps.append([e,n,2.2])
    # Distinct civic well, NOT a new source of water/reward.
    m.prism('civic-well','stone',24,44.3,0,1.5,1.5,.20,12,role='blocker')
    for i in range(12):
        a=i*math.tau/12
        m.prism('civic-well','stone',24+1.14*math.cos(a),44.3+1.14*math.sin(a),.2,.31,.31,.75,6,role='blocker')
    m.prism('civic-water','water',24,44.3,.48,.92,.92,.025,16,role='decor')
    m.extra['kinds']={**m.extra.get('kinds',{}),'civic-water':'continuous-visual'}
    for e in (3.2,44.8):
        for n in (6,18,30,42):
            # Suspended rock formations embed into the real roof.
            m.prism('vault-rock','rock',e,n,6.9,1.8,2.1,2.1,6,1.4,role='blocker',angle=n*.17)
    # Distinct roof ribs draw the eye to the market; minimum headroom
    # remains > 4m, below-roof geometry is actual mesh, not lighting.
    for n in (5.,15.,25.,35.,45.):
        for e in (6.,12.,36.,42.):
            h=6.7+abs(e-24)*.055
            m.prism('vault-rock','slate',e,n,h,1.1,1.5,9-h,7,1.6,role='blocker',angle=e*.23)
    m.route('market-arcade-return',[[24,24,0],[24,31,0],[24,40.9,0],[24,31,0],[24,24,0]])
    for e in (15.8,32.2):
        p=[[24,24,0],[24,29.7,0],[e,29.7,0],[e,32.1,0]]
        m.route('merchant-approach-'+str(e),p+p[-2::-1]);m.anchor('merchant-'+str(e),p[-1])
    m.room('market-arcade',[[14,30,0],[34,47,8.8]])
    m.anchor('well-view',[24,40.9,0])
    # Reuse shared legal material families and original audited water shader
    # from R5 art pass; local water remains independent.
    orig=C.tex_bind
    def bind(raw,shell=None):
        data,meta=orig(raw,shell);j,buf=C.parse_glb(data)
        for mat in j.get('materials',[]):
            if mat['name']=='uw-underground-water':
                p=mat['pbrMetallicRoughness'];p['baseColorFactor']=[.07,.32,.39,.60];p['roughnessFactor']=.24;mat['alphaMode']='BLEND';mat['doubleSided']=True
        return C.pack_glb(j,buf),meta
    try:C.tex_bind=bind;R.emit(m)
    finally:C.tex_bind=orig
if __name__=='__main__':market()
