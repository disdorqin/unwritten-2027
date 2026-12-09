//! Re-export an existing donor dwelling after a narrowly reviewed aperture
//! correction. The source floor plan/room/roof/furniture remain the same.
use std::{fs,path::PathBuf};
use mde_core::{Dwelling,PropKind};
use mde_mesh::{DwellingMeshOptions,gltf};
fn main()->Result<(),Box<dyn std::error::Error>>{
 let args:Vec<String>=std::env::args().collect();
 let input=PathBuf::from(&args[1]);let out=PathBuf::from(&args[2]);fs::create_dir_all(&out)?;
 let d:Dwelling=serde_json::from_slice(&fs::read(input)?)?;
 let errors=mde_dwelling::validate(&d);
 if !errors.is_empty(){return Err(format!("source validation errors: {:?}",errors).into())}
 // Keep the existing VKI replacement set; never render duplicate props.
 let mut visual=d.clone();
 for f in &mut visual.floors {f.props.retain(|p|!matches!(p.kind,PropKind::Table|PropKind::Bench|PropKind::Chest|PropKind::Crate|PropKind::Barrel|PropKind::Bed));}
 let near=mde_mesh::build_dwelling(&visual,&DwellingMeshOptions{door_leaves:false,..Default::default()});
 let far=mde_mesh::build_dwelling(&d,&DwellingMeshOptions{props:false,door_leaves:false,..Default::default()});
 fs::write(out.join("static.glb"),gltf::write_glb(&[near]))?;
 fs::write(out.join("lod1.glb"),gltf::write_glb(&[far]))?;
 fs::write(out.join("plan.svg"),mde_dwelling::render_svg_all(&d))?;
 println!("source aperture reexport ok {:?}",out);
 Ok(())
}
