//! Offline adapter. Uses pinned original Rust mesh and dwelling generators.
use std::{fs, path::PathBuf};
use mde_core::{TownParams,OpeningKind};
use mde_mesh::{DwellingMeshOptions,TownMeshOptions,gltf};
use serde_json::json;
fn main()->Result<(),Box<dyn std::error::Error>> {
 let out=PathBuf::from(std::env::args().nth(1).expect("output directory"));
 fs::create_dir_all(&out)?;
 let town=mde_town::generate_with(&TownParams{seed:42,patches:15,..Default::default()},Some(mde_town::Region::Storybook));
 fs::write(out.join("town.json"),serde_json::to_vec_pretty(&town)?)?;
 fs::write(out.join("town.svg"),mde_town::render_svg(&town))?;
 let streets=mde_mesh::build_town(&town,&TownMeshOptions{buildings:false,trees:false,bridges:false,yards:false,..Default::default()});
 println!("town: {} buildings, {} streets; layers {:?}",town.buildings.len(),town.streets.len(),streets.iter().map(|m| &m.name).collect::<Vec<_>>());
 // Preserve the original alley centreline; widen only this isolated production slice.
 let mut slice=town.clone();
 let mut street=town.streets[11].clone();
 street.width=3.5;
 slice.streets=vec![street.clone()];
 let road=mde_mesh::build_town(&slice,&TownMeshOptions{buildings:false,trees:false,bridges:false,yards:false,..Default::default()});
 let road:Vec<_>=road.into_iter().filter(|m|m.name=="streets").collect();
 fs::write(out.join("street.glb"),gltf::write_glb(&road))?;
 fs::write(out.join("street.json"),serde_json::to_vec_pretty(&street)?)?;
 let mut index=Vec::new();
 for b in &town.buildings {
  if index.len()>=10 {break}
  let mut p=mde_dwelling::from_building(b);
  p.floors=2;p.basement=false;p.storey_height=3.;p.cell_size=1.15;
  if let Some(app)=&mut p.appearance {app.custom_window=Some("window/casement_01".to_string());app.custom_door=None;}
  let d=mde_dwelling::generate(&p);
  if d.floors.len()!=2||!mde_dwelling::validate(&d).is_empty() {continue}
  // NPC grid validation alone does not certify a first-person stair.
  // Require at least 1.2m tread width after the authored 4cm edge inset
  // and a 28cm run at the patched 18 risers (16.67cm rise).
  let stairs:Vec<_>=d.floors.iter().flat_map(|f|&f.stairs).collect();
  if stairs.is_empty()||stairs.iter().any(|s|{
    let up=s.up.normalize();let side=mde_core::Vec2::new(-up.y,up.x);
    let span=|v:mde_core::Vec2|{let q:Vec<_>=s.footprint.0.iter().map(|p|p.dot(v)).collect();q.iter().cloned().fold(f32::NEG_INFINITY,f32::max)-q.iter().cloned().fold(f32::INFINITY,f32::min)};
    span(up)<5.04||span(side)<1.24
  }){continue}
  let opens=mde_mesh::opening_placements(&d);
  if opens.iter().filter(|o|o.kind==OpeningKind::Entrance).any(|o|o.width<1.0||o.height<2.1) {continue}
  if !mde_dwelling::validate::walkability(&d,0.20,0.27).is_empty(){continue}
  let dir=out.join(format!("house-{}",b.id));fs::create_dir_all(&dir)?;
  let opts=DwellingMeshOptions{door_leaves:false,..Default::default()};
  // Preserve the true furniture footprint record while removing only the
  // six items replaced by L12 geometry. No duplicate furniture shells.
  let mut visual=d.clone();
  for f in &mut visual.floors {f.props.retain(|p|!matches!(p.kind,mde_core::PropKind::Table|mde_core::PropKind::Bench|mde_core::PropKind::Chest|mde_core::PropKind::Crate|mde_core::PropKind::Barrel|mde_core::PropKind::Bed));}
  fs::write(dir.join("static.glb"),gltf::write_glb(&[mde_mesh::build_dwelling(&visual,&opts)]))?;
  fs::write(dir.join("lod1.glb"),gltf::write_glb(&[mde_mesh::build_dwelling(&d,&DwellingMeshOptions{props:false,door_leaves:false,..Default::default()})]))?;
  fs::write(dir.join("dwelling.json"),serde_json::to_vec_pretty(&d)?)?;
  fs::write(dir.join("building.json"),serde_json::to_vec_pretty(b)?)?;
  fs::write(dir.join("plan.svg"),mde_dwelling::render_svg_all(&d))?;
  let mut leaves=Vec::new();
  for (i,leaf) in mde_mesh::door_leaves(&d).into_iter().enumerate(){
   let file=format!("door-{i}.glb");fs::write(dir.join(&file),gltf::write_glb(&[leaf.model]))?;
   leaves.push(json!({"file":file,"hingePc":[leaf.hinge.x,leaf.hinge.y,leaf.hinge.z],"yaw":leaf.yaw,"width":leaf.width,"height":leaf.height,"level":leaf.level,"opening":leaf.opening,"openDir":leaf.open_dir}));
  }
  let openings:Vec<_>=opens.iter().map(|o|json!({"kind":o.kind,"level":o.level,"opening":o.opening,"centerPc":[o.center.x,o.center.y,o.center.z],"yaw":o.yaw,"width":o.width,"height":o.height,"wallThickness":o.wall_thickness})).collect();
  fs::write(dir.join("openings.json"),serde_json::to_vec_pretty(&json!({"openings":openings,"doorLeaves":leaves}))?)?;
  println!("validated house {}: rooms {:?}, {} leaves",b.id,d.floors.iter().map(|f|f.rooms.len()).collect::<Vec<_>>(),leaves.len());
  index.push(json!({"id":b.id,"patch":b.patch,"directory":format!("house-{}",b.id),"floors":2,"roomCount":d.floors.iter().map(|f|f.rooms.len()).sum::<usize>()}));
 }
 fs::write(out.join("index.json"),serde_json::to_vec_pretty(&index)?)?;
 if index.is_empty(){return Err("no validated two-level dwelling".into())}
 Ok(())
}
