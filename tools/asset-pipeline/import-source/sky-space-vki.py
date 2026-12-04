"""Use original CC0 VKI furniture builders in a fresh offline Blender process.
The upstream packed textures are not present in the source checkout. This
first geometry pass uses explicitly named flat PBR swatches, retaining UVs.
No SpriteRig, cutaway room, imported game or third-party package.
"""
from pathlib import Path
import sys, json, re
root=Path(__file__).resolve().parents[3]
cache=root/'.evidence/v4-sources'
sys.path.insert(0,str(cache/'bpy44'))
import bpy
src=cache/'medieval-village/src'
smithy='--smithy' in sys.argv
out=cache/('vki-smithy' if smithy else 'vki-props')
out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.name='VillageKit'
for p in [src/'core/vk_helpers.py',src/'core/vk_mat.py',src/'core/vk_kit.py']:
    bpy.data.texts.new(p.stem).write(p.read_text(encoding='utf8'))
g={}
exec(bpy.data.texts['vk_kit'].as_string(),g)
g=g['vk_kit_ns'](terrain=False,modules=False)
core=(src/'interior/vki_core.py').read_text(encoding='utf8')
home=(src/'interior/vki_props_home.py').read_text(encoding='utf8')
exec(compile(core,'vki_core','exec'),g)
def mat(name,color):
    m=bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(*color,1)
    bs.inputs['Roughness'].default_value=.82
    m.diffuse_color=(*color,1)
    return m
# Match the exact original stable slots; only material initialization is
# substituted for missing packed texture images. No vertex generator changed.
slots='Stone Plaster Wood RoofRed Window Iron FlowerPink FlowerYellow Leaf Glow Shutter_Teal Cloth_Red Cloth_Cream Apple Pumpkin Bread Hay Paper Water Bronze Stained Steel Thatch Planks Ashlar Burlap Soil Void Rock Clay Clock Foliage Crops BarkOak BarkBirch BarkPine Leaves Moss RockMossy BarkMossy EndGrain MushRed MushBrown MushStem MushGlow StoneBlock FieldStone Wattle Hide Pigskin Coal Net Goods StoneDressed Hewn'.split()
assert len(slots)==55
palette={'Wood':(.24,.12,.055),'Hewn':(.56,.34,.16),'Planks':(.43,.26,.12),'Shutter_Teal':(.12,.29,.27),'Iron':(.10,.11,.12),'Steel':(.44,.46,.49),'Cloth_Red':(.48,.09,.07),'Cloth_Cream':(.76,.68,.48),'Hay':(.67,.48,.19),'Bronze':(.53,.30,.10),'Stone':(.39,.36,.32),'StoneDressed':(.47,.41,.33),'Clay':(.55,.25,.15),'Plaster':(.78,.68,.53),'Goods':(.61,.45,.24)}
materials=[mat('M_VK_'+s,palette.get(s,(.38,.31,.22))) for s in slots]
# Extra exterior names referred to by VKI slot overrides.
for name in sorted(set(re.findall(r'M_VK_[A-Za-z0-9_]+',core+home))):
    if not bpy.data.materials.get(name):mat(name,(.40,.30,.19))
g['kit_mats']=lambda:materials
for name,sp in g['VKI_MAT_MAP'].items():
    if sp.get('kind')=='window':
        mat(name,(.46,.56,.66))
    elif 'ph' in sp:
        color=g['vki_srgb'](sp['ph'])
        tint=sp.get('tint') or (1,1,1)
        mat(name,tuple(c*t for c,t in zip(color,tint)))
    else:
        mat(name,tuple(sp.get('col',(.44,.35,.24))))

exec(compile((src/'interior/vki_fam_timber.py').read_text(encoding='utf8'),'vki_fam_timber','exec'),g)
exec(compile((src/'interior/vki_textiles.py').read_text(encoding='utf8'),'vki_textiles','exec'),g)
exec(compile(home,'vki_props_home','exec'),g)
selected=['SM_VKI_Prop_Table_Small','SM_VKI_Prop_Form_150','SM_VKI_Prop_Chest','SM_VKI_Prop_Crate','SM_VKI_Prop_Barrel','SM_VKI_Prop_Bed_Box']
index=[]
smithy_specs={
    'SM_VK_Smithy_Canopy':'smithy_canopy',
    'SM_VK_Smithy_Chimney':'smithy_chimney',
    'SM_VK_Prop_Bellows':'smith_bellows',
    'SM_VK_Prop_Anvil':'prop_anvil',
    'SM_VK_Prop_QuenchTub':'smith_quench',
    'SM_VK_Prop_Grindstone':'prop_grindstone',
    'SM_VK_Prop_ToolWall':'smith_toolwall',
    'SM_VK_Prop_CoalPile':'coal_pile',
}
if smithy:
    exec(compile((src/'modules/vk_mod_industry.py').read_text(encoding='utf8'),'vk_mod_industry','exec'),g)
    selected=list(smithy_specs)
    # Keep the source's common material slot order and original UVs. The
    # authoring cache still lacks the packed material textures.
    for name,color in {'M_VK_RoofRed':(.27,.32,.36),'M_VK_Glow':(.95,.27,.04),'M_VK_Coal':(.08,.07,.06),'M_VK_Water':(.19,.41,.46)}.items():mat(name,color)
for name in selected:
    if smithy:
        k=g['Kit']()
        g[smithy_specs[name]](k)
        ob=k.finish(name,bpy.context.scene.collection,wobble=False,grime=True,nudge=False)
    else:
        _,fn,kw,_=g['vki_spec_map']()[name]
        ob=g['vki_build_tmp'](name,fn,kw,bpy.context.scene.collection,'__vki_tmp__')
    ob.name=name
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True);bpy.context.view_layer.objects.active=ob
    path=out/(name+'.glb')
    bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,**({'export_vertex_color':'ACTIVE'} if smithy else {}))
    ob.data.calc_loop_triangles()
    bounds=[[min(v.co[i] for v in ob.data.vertices) for i in range(3)],[max(v.co[i] for v in ob.data.vertices) for i in range(3)]]
    index.append({'id':name,'file':path.name,'blenderBounds':bounds,'triangles':len(ob.data.loop_triangles),'materialStatus':'first-pass PBR; original UV and painted vertex AO retained' if smithy else 'first-pass flat PBR; original UV retained','source':'src/core/vk_helpers.py::'+smithy_specs[name] if smithy else 'src/interior/vki_props_home.py'})
    bpy.data.objects.remove(ob,do_unlink=True)
(out/'index.json').write_text(json.dumps(index,indent=2),encoding='utf8')
print(json.dumps(index,indent=2))
