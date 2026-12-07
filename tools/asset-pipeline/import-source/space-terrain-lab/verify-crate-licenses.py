"""Read lock graph and verify official crate archives in memory. No install/build."""
import hashlib, io, json, pathlib, subprocess, tarfile, tomllib
root=pathlib.Path(__file__).parent
lock=tomllib.loads((root/'vendor/cosmos-terrain/Cargo.lock').read_text())['package']
by_name={}
for row in lock: by_name.setdefault(row['name'],[]).append(row)
todo=['wasm-bindgen','console_error_panic_hook']; seen=set(); rows=[]; notices={}
while todo:
    dep=todo.pop()
    parts=dep.split(); name=parts[0]; version=parts[1] if len(parts)>1 else None
    choices=[p for p in by_name[name] if version is None or p['version']==version]
    if len(choices)!=1: raise ValueError((dep,choices))
    p=choices[0]; version=p['version']; key=f'{name}-{version}'
    if key in seen: continue
    seen.add(key); todo.extend(p.get('dependencies',[]))
    url=f'https://static.crates.io/crates/{name}/{key}.crate'
    row={'name':name,'version':version,'checksum':p['checksum'],'url':url,'dependencies':p.get('dependencies',[])}
    try:
        b=subprocess.check_output(['curl','--fail','--location','--silent','--show-error','--max-time','20',url],stderr=subprocess.PIPE)
        if hashlib.sha256(b).hexdigest()!=p['checksum']: raise ValueError('archive checksum mismatch')
        with tarfile.open(fileobj=io.BytesIO(b),mode='r:gz') as t:
            meta=tomllib.loads(t.extractfile(key+'/Cargo.toml').read().decode())['package']
            row.update(license=meta.get('license'),licenseFile=meta.get('license-file'),verified=True)
            for member in t.getmembers():
                tail=member.name.split('/')[-1].upper()
                if member.isfile() and (tail.startswith(('LICENSE','COPYING','NOTICE')) or tail=='COPYRIGHT') and member.size<100000:
                    notices[member.name]=t.extractfile(member).read().decode('utf8',errors='replace')
    except Exception as exc:row.update(verified=False,error=str(exc))
    rows.append(row)
print(json.dumps({'lockGraph':rows,'notices':notices},ensure_ascii=False))
