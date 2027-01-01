// Veröffentlicht neue Versionen für DynaTools: node dynatools/publish.js [id ...]   (ids: rewind glassdrop glasslink core)
const fs=require('fs'),path=require('path'),zlib=require('zlib'),crypto=require('crypto');
const D=__dirname,apps=path.join(D,'apps'),core=path.join(D,'core'),out=path.join(D,'packages'),only=process.argv.slice(2);fs.mkdirSync(out,{recursive:true});
const mf=path.join(out,'manifest.json');let m={apps:{}};try{m=JSON.parse(fs.readFileSync(mf,'utf8'))}catch{}
const src=[['core',core],...fs.readdirSync(apps).filter(d=>fs.existsSync(path.join(apps,d,'dyna.json'))).map(d=>[d,path.join(apps,d)])];
for(const[id,dir]of src){if(only.length&&!only.includes(id))continue;const i=JSON.parse(fs.readFileSync(path.join(dir,id==='core'?'core.json':'dyna.json'),'utf8'));
 const vor=(m.beta||{})[id]||m.apps[id];if(vor&&vor.version===i.version&&!process.env.FORCE){console.log(id,i.version,'schon veröffentlicht');continue}
 const files={};(function w(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){if(['node_modules','mobile','.git'].includes(e.name)&&d===dir&&!(e.name==='mobile'))continue;const p=path.join(d,e.name);e.isDirectory()?w(p):files[path.relative(dir,p).split(path.sep).join('/')]=fs.readFileSync(p).toString('base64')}})(dir);
 const b=zlib.gzipSync(JSON.stringify({id,version:i.version,files}),{level:9}),file=`${id}-${i.version}.dyna`;for(const f of fs.readdirSync(out))if(f.startsWith(id+'-')&&f.endsWith('.dyna'))fs.rmSync(path.join(out,f));
 fs.writeFileSync(path.join(out,file),b);const Z=i.beta?(m.beta=m.beta||{}):m.apps;if(i.beta)delete m.apps[id];else if(m.beta)delete m.beta[id];Z[id]={version:i.version,file,size:b.length,sha256:crypto.createHash('sha256').update(b).digest('hex'),needs:i.needs||1,...(i.neu?{neu:i.neu.slice(0,6)}:{})};console.log(id,i.version,(b.length/1e6).toFixed(2)+' MB')}
// Neues Grundgerüst (Electron, mitgelieferte Dateien): "base" in package.json um 1 erhöhen, dazu "baseV" (erste Version damit) und "baseNeu" (Neuerungen).
// Sobald dann das Setup als Release mit dem Tag der Version auf GitHub liegt, holen es sich alle Apps selbst.
const pk=JSON.parse(fs.readFileSync(path.join(D,'package.json'),'utf8'));m.basis={nr:pk.base||1,v:pk.baseV||pk.version,neu:pk.baseNeu||[]};
fs.writeFileSync(mf,JSON.stringify(m,null,1)+'\n');
