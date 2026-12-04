"""C offline native VKI conversion, reuses D's pinned source checkout and bpy44.
Read only D caches. No upstream source edits, runtime changes or scene cutaways.
The selected original geometry functions are executed unchanged.
"""
from pathlib import Path
import sys,json,re,subprocess,hashlib
root=Path(__file__).resolve().parents[3]
cache=root.parent/'window-d' /'.evidence/v4-sources'
vendor=cache/'medieval-village'
ref='80e0952f6f2b52dcf292c7fbd32fc2be85f9eb01'
assert subprocess.check_output(['git','-C',str(vendor),'rev-parse','HEAD'],text=True).strip()==ref
def upstream(p):
    return subprocess.check_output(['git','-C',str(vendor),'show',ref+':src/'+p]).decode('utf8')
sys.path.insert(0,str(cache/'bpy44'))
import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.name='VillageKit'
for p in ['core/vk_helpers.py','core/vk_mat.py','core/vk_kit.py']:
    bpy.data.texts.new(Path(p).stem).write(upstream(p))
g={}
exec(bpy.data.texts['vk_kit'].as_string(),g)
g=g['vk_kit_ns'](terrain=False,modules=False)
core=upstream('interior/vki_core.py')
exec(compile(core,'vki_core','exec'),g)
texts={n:upstream('interior/'+n+'.py') for n in g['VKI_TEXTS']}
def mat(name,color):
    m=bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes=True;bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(*color,1);bs.inputs['Roughness'].default_value=.82
    m.diffuse_color=(*color,1);return m
slots='Stone Plaster Wood RoofRed Window Iron FlowerPink FlowerYellow Leaf Glow Shutter_Teal Cloth_Red Cloth_Cream Apple Pumpkin Bread Hay Paper Water Bronze Stained Steel Thatch Planks Ashlar Burlap Soil Void Rock Clay Clock Foliage Crops BarkOak BarkBirch BarkPine Leaves Moss RockMossy BarkMossy EndGrain MushRed MushBrown MushStem MushGlow StoneBlock FieldStone Wattle Hide Pigskin Coal Net Goods StoneDressed Hewn'.split()
assert len(slots)==55
palette={'Wood':(.24,.12,.055),'Hewn':(.56,.34,.16),'Planks':(.43,.26,.12),'Iron':(.10,.11,.12),'Steel':(.44,.46,.49),'Cloth_Red':(.48,.09,.07),'Stone':(.39,.36,.32),'StoneDressed':(.47,.41,.33),'Rock':(.26,.28,.29),'Water':(.08,.28,.37),'Bronze':(.53,.30,.10),'Glow':(.85,.65,.25)}
materials=[mat('M_VK_'+s,palette.get(s,(.38,.31,.22))) for s in slots]
for name in sorted(set(re.findall(r'M_VK_[A-Za-z0-9_]+',core+''.join(texts.values())))):
    if not bpy.data.materials.get(name):mat(name,(.40,.30,.19))
g['kit_mats']=lambda:materials
for name,sp in g['VKI_MAT_MAP'].items():
    if sp.get('kind')=='window':mat(name,(.46,.56,.66))
    elif 'ph' in sp:
        color=g['vki_srgb'](sp['ph']);tint=sp.get('tint') or (1,1,1)
        mat(name,tuple(c*t for c,t in zip(color,tint)))
    else:mat(name,tuple(sp.get('col',(.44,.35,.24))))
# Retain original load order; textures are not executed as a prerequisite.
exec(compile(upstream('interior/vki_textiles.py'),'vki_textiles','exec'),g)
for name,src in texts.items():
    exec(compile(src,name,'exec'),g)
selected=[
 'Overlay_Track_Straight','Overlay_Track_Curve','Overlay_Track_Tee','Overlay_Track_Cross','Overlay_Track_End',
 'Prop_Mine_Cart_Ore','Prop_Mine_Set_Lamp','Prop_Mine_ToolRack','Prop_Mine_Bench','Prop_Mine_LanternPole',
 'Prop_Vein_Gold','Prop_Vein_Iron','Prop_Vein_Crystal','Prop_Mine_OrePile','Prop_Mine_Wheelbarrow',
 'Prop_Crystals','Prop_Stalagmites','Prop_Boulders','Prop_RockPillar_Full','Prop_Waterfall_Rock','Prop_Waterfall_Chasm',
 'Wall_Dwarf_Plain_300_Full','Wall_Dwarf_DoorWide_300_Full','Prop_Pillar_Dwarf_Full','Prop_Throne_Dwarf',
 'Prop_Statue_DwarfKing','Prop_Brazier_Dwarf','Prop_Forge_Dwarf','Prop_Anvil_Dwarf','Prop_Banner_Dwarf','Overlay_RuneCircle',
 'Wall_Mine_Plain_300_Full','Prop_Mine_Set','Rock_Cave_FFOO_A','Rock_Cave_FFOO_B','Rock_Cave_FFOO_C','Rock_Cave_OOFF_Adit','Prop_Mushrooms_Glow','Pit_Shaft_300x300']
out=root/'.evidence/c-native-vki/raw'
out.mkdir(parents=True,exist_ok=True)
index=[]
spec=g['vki_spec_map']()
for key in selected:
    name='SM_VKI_'+key
    _,fn,kw,_=spec[name]
    ob=g['vki_build_tmp'](name,fn,kw,bpy.context.scene.collection,'__vki_tmp__')
    ob.name=name
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True);bpy.context.view_layer.objects.active=ob
    path=out/(key.lower()+'.glb')
    bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,export_yup=True,export_extras=True)
    ob.data.calc_loop_triangles()
    bounds=[[min(v.co[i] for v in ob.data.vertices) for i in range(3)],[max(v.co[i] for v in ob.data.vertices) for i in range(3)]]
    props={}
    for k,v in ob.items():
        if k.startswith('vki_'):
            if hasattr(v,'to_list'):v=v.to_list()
            if isinstance(v,(str,int,float,list,bool)):props[k]=v
    data=path.read_bytes()
    index.append({'id':name,'file':path.name,'boundsENH':bounds,'triangles':len(ob.data.loop_triangles),'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data),'materials':[m.name for m in ob.data.materials],'metadata':props})
    bpy.data.objects.remove(ob,do_unlink=True)
    print('native',name,index[-1]['triangles'],flush=True)
dest=root/'assets-source/world-v4/underground/native-vki';dest.mkdir(parents=True,exist_ok=True)
problems=[]
plan=g['vki_parse_plan'](g['VKI_PLANS']['VKI_Mine_M1'])
tracks=g['vki_mine_tracks'](g['VKI_ROOMS']['VKI_Mine_M1'],plan,problems)
assert not problems,problems
(dest/'mine-source-tracks.json').write_text(json.dumps(tracks,indent=2),encoding='utf8')
(dest/'index.json').write_text(json.dumps({'sourceRevision':ref,'license':'CC0-1.0','rawCache':str(out.relative_to(root)).replace('\\','/'),'materialStatus':'original UV/color attributes, named flat PBR fallback; texture index is separate','materialBindings':g['VKI_MAT_MAP'],'assets':index},indent=2),encoding='utf8')
print('NATIVE DONE',len(index),sum(a['triangles'] for a in index),flush=True)
