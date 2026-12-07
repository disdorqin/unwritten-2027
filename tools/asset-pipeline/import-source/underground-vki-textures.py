"""Generate actual upstream textures at reduced offline resolution.
Use D's shared Blender/Python environment, with C-only output directory.
The only upstream source substitution is the original author's absolute output root.
"""
from pathlib import Path
import sys,json,subprocess,hashlib,re
root=Path(__file__).resolve().parents[3]
cache=root.parent/'window-d'/'.evidence/v4-sources'
vendor=cache/'medieval-village'
ref='80e0952f6f2b52dcf292c7fbd32fc2be85f9eb01'
assert subprocess.check_output(['git','-C',str(vendor),'rev-parse','HEAD'],text=True).strip()==ref
sys.path.insert(0,str(cache/'bpy44'))
import bpy
def src(p):return subprocess.check_output(['git','-C',str(vendor),'show',ref+':src/'+p]).decode('utf8')
out=root/'public/models/world-v4/underground/native-materials'
out.mkdir(parents=True,exist_ok=True)
# Source vk_tex.py creates its own assets/textures path during import.
# Redirect that exact path before execution. No write to the author/D checkout.
base=src('textures/vk_tex.py')
base,n=re.subn(r'^VK_ROOT=.*$',lambda _: 'VK_ROOT='+repr(str(root/'.evidence/c-native-texture-cache')),base,count=1,flags=re.M)
assert n==1
g={}
exec(compile(base,'vk_tex','exec'),g)
g['TEXDIR']=str(out)
for f in ['textures/vk_texgen.py','textures/vk_tex2.py','core/vk_mat.py','interior/vki_tex.py','interior/vki_tex_dungeon.py']:
    exec(compile(src(f),f,'exec'),g)
S=1024
jobs=[
('T_VKI_CaveRock','vki_gen_rockface',dict(S=S,seed=95,T=1.5,depth=.10)),
('T_VKI_CaveTop','vki_gen_rocktop',dict(S=S,seed=97,T=1.2,depth=.012)),
('T_VKI_CaveFloor','vki_gen_earthfloor',dict(S=S,seed=93,T=3.0,depth=.03,rushes=0.,soot=.35)),
('T_VKI_DwarfIn','vki_gen_blocks',dict(S=S,seed=101,T=1.5,nrow=3,blocks=(2,1,2),pal=('S6','S3'),mortar='#232326',chip=.25,depth=.03,gap=.0032,wjit=.10,min_sep=.30,tone=.62,mtone=1.,cham_m=.02,dnoise=.0015,dfmax=10,rows=(.5,.5,.5),vrange=(.86,1.06),warm_amp=.6)),
('T_VKI_DwarfFloor','vki_gen_dwarffloor',dict(S=S)),
('T_VKI_DwarfFlag','vki_gen_blocks',dict(S=S,seed=121,T=3.,nrow=4,blocks=(2,3,2,3),pal=('S6','S3'),mortar='#26272A',chip=.12,depth=.02,gap=.0026,wjit=.12,min_sep=.30,tone=.76,mtone=1.,cham_m=.015,dnoise=.0012,dfmax=8,vrange=(.90,1.05),warm_amp=.4)),
('T_VKI_StoneBlockIn','vki_gen_stoneblock_in',dict(S=S)),
('T_VK_Wood','gen_wood',dict(S=512)),
('T_VKI_PlasterIn','vki_gen_plaster_in',dict(S=S,seed=23,T=1.5,depth=.015,blot=.2)),
('T_VKI_Boards_NS','vki_gen_floorboards',dict(S=S,seed=611,T=3.,depth=.02,nb=12,joints=3,orient='NS')),
('T_VKI_Flagstone','vki_gen_blocks',dict(S=S,seed=15,T=3.,nrow=6,blocks=(4,6,5,5,4,6),pal=('S1','S2','S4'),mortar='#5E564C',chip=.5,gap=.005,wjit=.34,tone=.64,mtone=.85,cham_m=.018,dnoise=.0022,dfmax=10,rows=(.62,.40,.55,.45,.58,.40),vrange=(.86,1.10),warm_amp=2.0))]
dest=root/'assets-source/world-v4/underground/native-vki'
receipt=dest/'texture-index.json'
prior=json.loads(receipt.read_text(encoding='utf8')) if receipt.exists() else {}
old={x['prefix']:x for x in prior.get('sets',[])} if prior.get('sourceRevision')==ref else {}
rows=[];hits=0;misses=0
for prefix,name,kw in jobs:
    if name.startswith('vki_'):kw['out_prefix']=prefix
    key=hashlib.sha256(json.dumps([ref,'native-texture-v1',name,kw,bpy.app.version_string],sort_keys=True).encode()).hexdigest()
    rec=old.get(prefix,{})
    same=rec.get('generator')==name and json.dumps(rec.get('parameters'),sort_keys=True)==json.dumps(kw,sort_keys=True)
    files=rec.get('maps',{})
    if same and rec.get('dependencyHash',key)==key and set(files)=={'BC','N','R'} and all((out/v['uri']).is_file() and hashlib.sha256((out/v['uri']).read_bytes()).hexdigest()==v['sha256'] for v in files.values()):
        rows.append({**rec,'dependencyHash':key});hits+=1
        print('cache hit',prefix,flush=True);continue
    g[name](**kw);misses+=1
    maps={}
    for role in ('BC','N','R'):
        p=out/(prefix+'_'+role+'.png')
        assert p.exists(),p
        data=p.read_bytes()
        maps[role]=dict(uri=p.name,sha256=hashlib.sha256(data).hexdigest(),bytes=len(data),size=list(bpy.data.images[p.stem].size))
    rows.append(dict(prefix=prefix,generator=name,parameters=kw,maps=maps,dependencyHash=key))
    print('upstream texture',prefix,[(k,v['size']) for k,v in maps.items()],flush=True)
print('TEXTURE CACHE',hits,'hits',misses,'misses',flush=True)
receipt.write_text(json.dumps(dict(sourceRevision=ref,license='CC0-1.0',resolutionNote='1024 source raster then native down2; wood 512',sets=rows),indent=2),encoding='utf8')
