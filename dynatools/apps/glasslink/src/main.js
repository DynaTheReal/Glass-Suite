const {app,BrowserWindow,ipcMain,Tray,Menu,screen,desktopCapturer,safeStorage,clipboard,nativeImage,utilityProcess,session,powerMonitor,shell}=require('electron');
const path=require('path'),fs=require('fs'),os=require('os'),crypto=require('crypto');const {Net}=require('./net');
const T=!!process.env.GL_TEST,WIN=process.platform==='win32';
if(process.env.GL_DATA)app.setPath('userData',process.env.GL_DATA);
app.setAppUserModelId('de.glasslink.app');
app.commandLine.appendSwitch('disable-features','WebRtcHideLocalIpsWithMdns,CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
for(const s of['disable-renderer-backgrounding','disable-backgrounding-occluded-windows','disable-background-timer-throttling'])app.commandLine.appendSwitch(s);
if(!app.requestSingleInstanceLock())app.quit();else{
const F=()=>path.join(app.getPath('userData'),'glasslink.json'),EXIT={X:0x58,F10:0x79,Ende:0x23};
const LOG=[];function note(...a){LOG.push(new Date().toTimeString().slice(0,8)+' '+a.join(' '));if(LOG.length>400)LOG.shift();try{const f=path.join(app.getPath('userData'),'glasslink.log');if(fs.existsSync(f)&&fs.statSync(f).size>4e5)fs.renameSync(f,f+'.alt');fs.appendFileSync(f,new Date().toLocaleDateString('sv')+' '+LOG[LOG.length-1]+'\n')}catch{}}
let S,net,ui,tray,quitting=false,engine,engineReady=false,engineQ=[],inp,banner,hook,hookFor=null;
const viewers=new Map(),hosts=new Map(); // sid -> {win,friend} / {friend,on}
const enc=s=>safeStorage.isEncryptionAvailable()?'e:'+safeStorage.encryptString(s).toString('base64'):'p:'+s;
const dec=s=>s.startsWith('e:')?safeStorage.decryptString(Buffer.from(s.slice(2),'base64')):s.slice(2);
function load(){let d={};try{d=JSON.parse(fs.readFileSync(F(),'utf8'));d.friends=d.friends.map(({allow,...f})=>({...f,perm:f.perm||(allow===false?'off':'control'),secret:dec(f.secret),alt:(f.alt||[]).map(dec)}))}catch(e){ // nie die Freunde überschreiben, wenn der Schlüssel nicht passt
    if(fs.existsSync(F()))try{fs.copyFileSync(F(),F()+'.sicher-'+Date.now())}catch{}note('[laden]',e.message);d={}}
  S={id:crypto.randomUUID(),name:os.hostname().slice(0,40),theme:'dark',autostart:true,reachable:true,exit:'X',clip:true,setup:false,log:[],friends:[],...d};save()}
function save(){try{fs.mkdirSync(path.dirname(F()),{recursive:true});fs.writeFileSync(F()+'.t',JSON.stringify({...S,friends:S.friends.map(f=>({...f,secret:enc(f.secret),alt:(f.alt||[]).map(enc)}))}));fs.renameSync(F()+'.t',F())}catch(e){console.error(e)}}
function autostart(){if(WIN&&app.isPackaged&&!T)app.setLoginItemSettings({openAtLogin:S.autostart,name:'GlassLink',args:['--hidden']})}
const wp=o=>({preload:path.join(__dirname,'preload.js'),contextIsolation:true,sandbox:true,...o});
const HUB=typeof DYNA!=='undefined';if(HUB)DYNA.busy(()=>hosts.size>0||viewers.size>0);
const lock=w=>{w.webContents.setWindowOpenHandler(()=>({action:'deny'}));w.webContents.on('will-navigate',e=>e.preventDefault());return w};
const ico=()=>nativeImage.createFromPath(path.join(__dirname,'icon.png'));
function state(){return{hub:HUB,name:S.name,setup:S.setup,clip:S.clip,log:S.log,code:net.code,online:net.online(),theme:S.theme,autostart:S.autostart,reachable:S.reachable,exit:S.exit,version:app.getVersion(),
  friends:S.friends.map(f=>({id:f.id,name:f.nick||f.name,real:f.name,perm:f.perm,view:!!net.info.get(f.id)?.view,on:net.isOn(f.id),ok:net.info.get(f.id)?.ok!==false,open:[...viewers.values()].some(v=>v.friend.id===f.id),live:[...viewers.values()].some(v=>v.on&&v.friend.id===f.id),here:[...hosts.values()].some(h=>h.on&&h.friend.id===f.id)}))}}
const push=()=>{if(ui&&!ui.isDestroyed())ui.webContents.send('state',state())};
const tbo=()=>S.theme==='dark'?{color:'#262624',symbolColor:'#c2c0b6',height:44}:{color:'#faf9f5',symbolColor:'#5e5d59',height:44};
const nm=f=>{const x=S.friends.find(y=>y.id===f.id)||f;return x.nick||x.name};
function log(dir,f,from){S.log=[{dir,name:nm(f),at:from,min:Math.round((Date.now()-from)/60000)},...S.log].slice(0,60);save()}
function showUI(){if(ui&&!ui.isDestroyed()){ui.show();ui.focus();return}
  ui=lock(new BrowserWindow({width:1060,height:690,minWidth:820,minHeight:560,titleBarStyle:'hidden',titleBarOverlay:tbo(),show:false,backgroundColor:tbo().color,icon:ico(),title:'GlassLink',webPreferences:wp()}));
  ui.loadFile(path.join(__dirname,'ui.html'),{query:{t:S.theme}});ui.once('ready-to-show',()=>ui.show());
  ui.on('close',e=>{if(!quitting){e.preventDefault();ui.hide()}})}

// ---------- PC, der gesteuert wird ----------
function input(){if(!inp){inp=utilityProcess.fork(path.join(__dirname,'input.js'),[],{serviceName:'GlassLink Eingabe'});
  inp.on('message',m=>{if(engine)engine.webContents.send('hostinfo',m)});inp.on('exit',()=>{inp=null})}return inp}
function toEngine(c,d){if(!engine){engineReady=false;engineQ=[];
    engine=lock(new BrowserWindow({show:false,width:300,height:200,webPreferences:wp({backgroundThrottling:false})}));engine.loadFile(path.join(__dirname,'engine.html'));const en=engine;en.webContents.once('did-finish-load',()=>{try{os.setPriority(en.webContents.getOSProcessId(),-7)}catch{}})}
  if(engineReady)engine.webContents.send(c,d);else engineQ.push([c,d])}
async function screens(){const ds=screen.getAllDisplays(),src=await desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:0,height:0}});const pid=screen.getPrimaryDisplay().id;
  return ds.sort((a,b)=>(b.id===pid)-(a.id===pid)||a.bounds.x-b.bounds.x).map((d,i)=>({src:(src.find(s=>s.display_id===String(d.id))||src[i]||src[0])?.id,d}))}
const phys=d=>{if(WIN){const r=screen.dipToScreenRect(null,d.bounds);return[r.x,r.y,r.width,r.height]}const b=d.bounds,s=d.scaleFactor;return[b.x*s,b.y*s,b.width*s,b.height*s]};
function dropHost(sid,tell){const h=hosts.get(sid);if(!h)return;hosts.delete(sid);if(h.on)log('in',h.friend,h.at);for(const[k,x]of files)if(x.sid===sid)endFile(k,false);clipWatch();if(tell)net.send(h.friend,{t:'end',sid});if(engine)engine.webContents.send('close',sid);
  if(inp)inp.postMessage(['x']);drawBanner();push();
  if(!hosts.size)setTimeout(()=>{if(!hosts.size){if(engine){engine.destroy();engine=null}if(inp){inp.kill();inp=null}}},1500)}
function drawBanner(foto){if(typeof foto!=='string')foto='';const names=[...new Set([...hosts.values()].filter(h=>h.on).map(h=>nm(h.friend)))];
  if(!names.length&&!foto){if(banner){banner.destroy();banner=null}return}
  if(!banner){const a=screen.getPrimaryDisplay().bounds,w=360,h=58;
    banner=lock(new BrowserWindow({x:Math.round(a.x+(a.width-w)/2),y:a.y+6,width:w,height:h,frame:false,transparent:true,resizable:false,skipTaskbar:true,focusable:false,alwaysOnTop:true,hasShadow:false,show:false,webPreferences:wp()}));
    banner.setAlwaysOnTop(true,'screen-saver');banner.loadFile(path.join(__dirname,'banner.html'),{query:{t:S.theme}});
    banner.webContents.on('did-finish-load',()=>{if(banner){banner.showInactive();banner.webContents.send('names',{names:banner.names,foto:banner.foto})}})}
  banner.names=names;banner.foto=foto;banner.webContents.send('names',{names,foto})}

// ---------- PC, der steuert ----------
function connect(id,still){const f=S.friends.find(x=>x.id===id);if(!f)return;
  const ex=[...viewers.values()].find(v=>v.friend.id===id);if(ex){ex.win.show();ex.win.focus();ex.win.webContents.send('again');return}
  note('[steuern]',f.name,'online='+net.isOn(f.id),'info='+JSON.stringify(net.info.get(f.id)||null));
  const w=lock(new BrowserWindow({width:1280,height:800,minWidth:640,minHeight:400,frame:false,show:false,backgroundColor:tbo().color,icon:ico(),title:nm(f)+' – GlassLink',webPreferences:wp({backgroundThrottling:false})}));
  const v={win:w,friend:f,sid:null,full:false};viewers.set(w.webContents.id,v);const wid=w.webContents.id;
  w.loadFile(path.join(__dirname,'viewer.html'),{query:{old:net.info.get(f.id)?.v===20?1:'',n:nm(f),t:S.theme,x:S.exit}});if(!still)w.once('ready-to-show',()=>w.show());
  w.on('blur',()=>grab(v,false));w.on('focus',()=>{if(v.full)grab(v,true)});
  w.on('enter-full-screen',()=>{v.full=true;w.webContents.send('full',true);if(w.isFocused())grab(v,true)});
  w.on('leave-full-screen',()=>{v.full=false;grab(v,false);if(!w.isDestroyed())w.webContents.send('full',false)});
  w.on('closed',()=>{grab(v,false);viewers.delete(wid);if(v.on)log('out',f,v.at);clipWatch();if(v.sid)net.send(f,{t:'end',sid:v.sid});push()});push()}
function grab(v,on){if(!v.win.isDestroyed()&&!on)v.win.webContents.send('release');
  if(!WIN||(on&&net.info.get(v.friend.id)?.view))return;
  if(on){hookFor=v;if(!hook){hook=utilityProcess.fork(path.join(__dirname,'hook.js'),[],{serviceName:'GlassLink Tasten'});
      hook.on('message',m=>{const w=hookFor;if(!w||w.win.isDestroyed())return;if(m.exit)w.win.setFullScreen(false);else if(m.k)w.win.webContents.send('key',m.k)});hook.on('exit',()=>{hook=null})}
    hook.postMessage({on:true,exit:EXIT[S.exit]})}
  else if(hookFor===v){hookFor=null;if(hook){const h=hook;hook=null;h.postMessage({on:false});setTimeout(()=>h.kill(),150)}}}

function onMsg(f,o){
  if(o.t==='bild'&&o.rid)return void bildSchicken(f,o);if(o.t==='bildteil')return bildTeil(f,o);if(o.t==='sag')return sagRein(f,o);if(o.t==='sagok'){const w=sagt.get(o.rid);if(w&&w.id===f.id)w.ok(o.wie==='vorgelesen'?'vorgelesen':'gezeigt');return}
  if(o.t==='sig'&&o.offer){ // Freund möchte steuern
    note('[anfrage]','von',f.name);if(hosts.has(o.sid)){if(hosts.get(o.sid).friend.id===f.id)toEngine('sig',o);return}
    if(!S.reachable||f.perm==='off'){net.send(f,{t:'deny',sid:o.sid});return}
    if(hosts.size>=4)return;hosts.set(o.sid,{friend:f,on:false});input();toEngine('sig',{...o,perm:f.perm});
    setTimeout(()=>{const h=hosts.get(o.sid);if(h&&!h.on)dropHost(o.sid)},30000);return}
  const h=hosts.get(o.sid);if(h&&h.friend.id===f.id){if(o.t==='sig')toEngine('sig',o);if(o.t==='end')dropHost(o.sid);return}
  for(const v of viewers.values())if(v.sid&&v.sid===o.sid&&v.friend.id===f.id)v.win.webContents.send('sig',o);
  if(o.t==='unfriend')remove(f,false)}
function remove(f,tell){if(tell)net.send(f,{t:'unfriend'});for(const[s,h]of hosts)if(h.friend.id===f.id)dropHost(s,true);for(const v of viewers.values())if(v.friend.id===f.id)v.win.close();
  net.unwatch(f);S.friends=S.friends.filter(x=>x.id!==f.id);save();push()}

// ---------- Nur ein Bild: ohne Verbindung, ein einziges Foto vom anderen Bildschirm ----------
const bilder=new Map(),gucker=new Map();let guckT=null;
function bildHolen(id,mon){const f=S.friends.find(x=>x.id===id);if(!f)return Promise.resolve({err:'Diesen PC gibt es nicht mehr.'});if(!net.isOn(id))return Promise.resolve({err:nm(f)+' ist offline.'});const rid=crypto.randomUUID(),neu=(net.info.get(id)?.v||20)>=22;
  return new Promise(res=>{const ende=r=>{clearTimeout(t);clearInterval(iv);bilder.delete(rid);res(r)},los=()=>net.send(f,{t:'bild',rid,mon:mon||0}),iv=setInterval(los,3000),t=setTimeout(()=>ende({err:neu?nm(f)+' antwortet nicht.':nm(f)+' braucht dafür das neueste DynaTools. Es lädt sich dort von selbst.'}),neu?14000:7000);bilder.set(rid,{id,l:[],n:0,ende});los();note('[bild]','frage',f.name)})}
async function bildSchicken(f,o){const rid=String(o.rid).slice(0,40);if(!S.reachable||f.perm==='off')return net.send(f,{t:'bildteil',rid,err:'aus'});const w=gucker.get(rid);if(w)return w.l&&w.l.forEach(x=>net.send(f,x));if([...gucker.values()].filter(x=>x.id===f.id&&Date.now()-x.at<10000).length>8)return;const e={id:f.id,at:Date.now(),l:null};gucker.set(rid,e);setTimeout(()=>gucker.delete(rid),30000);
  try{const ds=(await screens()).map(s=>s.d),i=((+o.mon||0)%ds.length+ds.length)%ds.length,d=ds[i],k=Math.min(1,1920/(d.size.width*d.scaleFactor)),src=await desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:Math.round(d.size.width*d.scaleFactor*k),height:Math.round(d.size.height*d.scaleFactor*k)}}),s=src.find(x=>x.display_id===String(d.id))||src[i]||src[0];if(!s||s.thumbnail.isEmpty())throw Error('leer');let q=82,b=s.thumbnail.toJPEG(q);while(b.length>420000&&q>40)b=s.thumbnail.toJPEG(q-=12);const t=b.toString('base64'),G=88000,n=Math.ceil(t.length/G);
    e.l=Array.from({length:n},(_,j)=>({t:'bildteil',rid,i:j,n,m:i,ms:ds.length,d:t.slice(j*G,(j+1)*G)}));e.l.forEach(x=>net.send(f,x));note('[bild]','geschickt an',f.name,Math.round(b.length/1000)+' KB');gesehen(f)}catch(x){note('[bild]','ging nicht:',x.message);net.send(f,{t:'bildteil',rid,err:'leer'})}}
// Wer ein Bild holt, steht kurz oben am Bildschirm und im Verlauf
function gesehen(f){clearTimeout(guckT);S.log=[{dir:'bild',name:nm(f),at:Date.now(),min:0},...S.log].slice(0,60);save();push();const da=[...hosts.values()].some(h=>h.on);if(!da){drawBanner(nm(f));guckT=setTimeout(()=>drawBanner(),4500)}}
function bildTeil(f,o){const b=bilder.get(o.rid);if(!b||b.id!==f.id)return;if(o.err)return b.ende({err:o.err==='aus'?nm(f)+' hat den Zugriff ausgeschaltet.':nm(f)+' kann seinen Bildschirm gerade nicht zeigen.'});if(!(o.n>0&&o.n<40&&o.i>=0&&o.i<o.n)||typeof o.d!=='string'||b.l[o.i])return;b.l[o.i]=o.d;if(++b.n===o.n)b.ende({src:'data:image/jpeg;base64,'+b.l.join('').replace(/[^A-Za-z0-9+/=]/g,''),mon:o.m,ms:o.ms,at:Date.now()})}
// ---------- Nachrichten zwischen Jarvis und Jarvis ----------
const sagt=new Map(),sagN=new Map();
function sag(id,text){const f=S.friends.find(x=>x.id===id);if(!f)return Promise.reject(Error('Diesen Freund gibt es nicht mehr'));if(!net.isOn(id))return Promise.reject(Error(nm(f)+' ist gerade offline'));if((net.info.get(id)?.v||20)<23)return Promise.reject(Error(nm(f)+' braucht dafür das neueste DynaTools'));const rid=crypto.randomUUID();
  return new Promise((r,x)=>{const los=()=>net.send(f,{t:'sag',rid,text:String(text).slice(0,300)}),iv=setInterval(los,2500),ende=()=>{clearInterval(iv);clearTimeout(t);sagt.delete(rid)},t=setTimeout(()=>{ende();x(Error(nm(f)+' antwortet nicht'))},9000);sagt.set(rid,{id,ok:w=>{ende();r(w)}});los()})}
function sagRein(f,o){if(f.perm==='off'||typeof o.text!=='string'||!o.text.trim())return;const rid=String(o.rid).slice(0,40),n=Date.now(),l=(sagN.get(f.id)||[]).filter(x=>n-x.at<60000),alt=l.find(x=>x.rid===rid);if(alt)return net.send(f,{t:'sagok',rid,wie:alt.wie});if(l.length>=12)return;const text=o.text.replace(/[\u0000-\u001f]/g,' ').trim().slice(0,300);let wie='';try{wie=HUB&&DYNA.frag?DYNA.frag('jarvis','nachricht',{id:f.id,von:nm(f),text}):''}catch{}
  if(!wie){try{const{Notification}=require('electron');new Notification({title:nm(f),body:text}).show()}catch{}wie='gezeigt'}l.push({rid,at:n,wie});sagN.set(f.id,l);net.send(f,{t:'sagok',rid,wie})}
if(HUB&&DYNA.dienst){DYNA.dienst('freunde',()=>S.friends.map(f=>({id:f.id,name:nm(f),on:net.isOn(f.id)})));DYNA.dienst('sag',sag);DYNA.dienst('nick',(id,n)=>{const f=S.friends.find(x=>x.id===id);if(f){f.nick=String(n).trim().slice(0,40);save();push()}})}
const perm=h=>S.friends.find(x=>x.id===h.friend.id)?.perm;
// ---------- Zwischenablage: nur Text, nur solange verbunden ----------
let clipT=null,lastClip='';const thumbs=new Map();
const clipOut=()=>[...hosts.values()].some(h=>h.on&&perm(h)==='control')||[...viewers.values()].some(v=>v.on);
function clipWatch(){const on=S.clip&&clipOut();if(on===!!clipT)return;clearInterval(clipT);clipT=null;if(!on)return;let first=true,busy=false;
  const me=clipT=setInterval(async()=>{if(busy)return;busy=true;let t='';try{t=await clipboard.readText()}catch{}finally{busy=false}
    if(clipT!==me)return;if(first){first=false;lastClip=t;return}if(t===lastClip)return;lastClip=t;if(!t||t.length>60000)return;
    for(const[sid,h]of hosts)if(h.on&&perm(h)==='control'&&engine)engine.webContents.send('clip',{sid,t});for(const v of viewers.values())if(v.on)v.win.webContents.send('clip',t)},500)}
function setClip(t){if(!S.clip||typeof t!=='string'||!t||t.length>60000||t===lastClip)return;lastClip=t;Promise.resolve(clipboard.writeText(t)).catch(()=>{})}
// ---------- Dateien empfangen ----------
const files=new Map(),inbox=()=>process.env.GL_INBOX||path.join(app.getPath('downloads'),'GlassLink');
function safeName(n){n=String(n).split(/[\\/]/).pop().replace(/[<>:"|?*\x00-\x1f]/g,'_').replace(/^[. ]+|[. ]+$/g,'').slice(0,150)||'Datei';return/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)?'_'+n:n}
function endFile(k,ok){const x=files.get(k);if(!x)return null;files.delete(k);fs.closeSync(x.fd);if(!ok){fs.rmSync(x.tmp,{force:true});return null}
  const p=path.parse(x.name);let f=path.join(inbox(),x.name),i=2;while(fs.existsSync(f))f=path.join(inbox(),`${p.name} (${i++})${p.ext}`);fs.renameSync(x.tmp,f);return path.basename(f)}

const from=(e,w)=>w&&!w.isDestroyed()&&e.sender===w.webContents;
ipcMain.handle('state',e=>from(e,ui)?state():null);
ipcMain.handle('join',async(e,c)=>{if(!from(e,ui))return;try{const f=await net.join(c);return{ok:true,name:f.name}}catch(x){return{err:x.message}}});
ipcMain.handle('bild',(e,m)=>from(e,ui)?bildHolen(m.id,m.mon):null);
ipcMain.on('ui',(e,m)=>{if(!from(e,ui))return;const f=S.friends.find(x=>x.id===m.id);switch(m.a){
  case'copy':clipboard.writeText(net.code);break;case'newcode':net.rotate();break;case'bildkopie':{const b=/^data:image\/jpeg;base64,/.test(m.src)&&nativeImage.createFromDataURL(m.src);if(b&&!b.isEmpty()){if(clipboard.writeImage)clipboard.writeImage(b);else{const{ClipboardItem}=require('electron');clipboard.write([new ClipboardItem({'image/png':new Blob([b.toPNG()],{type:'image/png'})})]).catch(()=>{})}}break}case'bildspeichern':{const x=S.friends.find(x=>x.id===m.id);if(/^data:image\/jpeg;base64,/.test(m.src)){const d=path.join(app.getPath('pictures'),'GlassLink');fs.mkdirSync(d,{recursive:true});const p=path.join(d,safeName((x?nm(x):'PC')+' '+new Date().toLocaleString('sv').replace(/:/g,'-')+'.jpg'));fs.writeFileSync(p,Buffer.from(m.src.slice(23),'base64'));shell.showItemInFolder(p)}break}case'connect':connect(m.id);break;
  
  case'remove':if(f)remove(f,true);break;
  case'perm':if(f&&['control','view','off'].includes(m.v)){f.perm=m.v;for(const[s,h]of hosts)if(h.friend.id===f.id){if(m.v==='off')dropHost(s,true);else{h.friend=f;if(m.v==='view'&&inp)inp.postMessage(['x']);toEngine('perm',{sid:s,perm:m.v})}}save();net.hello(true);push()}break;
  case'nick':if(f){f.nick=String(m.v||'').trim().slice(0,40);save();push()}break;case'clearlog':S.log=[];save();push();break;
  case'report':clipboard.writeText('GlassLink '+app.getVersion()+' '+os.release()+'\nServer '+net.cl.map(c=>c.connected?'an':'aus').join(' ')+'\n'+LOG.join('\n'));break;case'folder':fs.mkdirSync(inbox(),{recursive:true});shell.openPath(inbox());break;
  case'set':if(m.k==='name'&&String(m.v).trim())S.name=String(m.v).trim().slice(0,40);
    if(m.k==='theme'){S.theme=m.v==='light'?'light':'dark';try{ui.setTitleBarOverlay(tbo())}catch{}}if(m.k==='clip'){S.clip=!!m.v;clipWatch()}if(m.k==='setup'){const neu=!S.setup;S.setup=true;if(HUB&&neu)net.start()}if(m.k==='exit'&&EXIT[m.v])S.exit=m.v;if(m.k==='autostart'){S.autostart=!!m.v;autostart()}
    if(m.k==='reachable'){S.reachable=!!m.v;if(!S.reachable)for(const s of[...hosts.keys()])dropHost(s,true)}
    save();net.hello(true);push();break}});
ipcMain.on('viewer',(e,m)=>{const v=viewers.get(e.sender.id);if(!v)return;switch(m.a){
  case'fertig':if(v.fertig)v.fertig(!!m.d);break;
  case'sig':if(m.d.offer){if(v.sid&&v.sid!==m.d.sid)net.send(v.friend,{t:'end',sid:v.sid});v.sid=m.d.sid}net.send(v.friend,{t:'sig',...m.d});break;
  case'live':if(m.d&&!v.on)v.at=Date.now();else if(!m.d&&v.on)log('out',v.friend,v.at);v.on=!!m.d;clipWatch();push();break;case'log':note('[verbindung]',v.friend.name,String(m.d).slice(0,300));break;case'clip':setClip(m.d);break;case'thumb':if(typeof m.d==='string'&&m.d.length<4e5&&m.d.startsWith('data:image/jpeg'))thumbs.set(v.friend.id,m.d);if(ui&&!ui.isDestroyed())ui.webContents.send('thumb',{id:v.friend.id,src:m.d});break;case'full':v.win.setFullScreen(!v.win.isFullScreen());break;case'close':v.win.close();break;case'min':v.win.minimize();break;
  case'max':v.win.isMaximized()?v.win.unmaximize():v.win.maximize();break}});
// Teilen aus anderen DynaTools-Apps: an den Freund, dessen PC gerade offen ist
const sendbar=new Map(),offen=()=>[...viewers.values()].filter(v=>v.on);
const schicke=(v,l,zu)=>v.win.webContents.send('schick',l.map(p=>{const id=crypto.randomUUID();sendbar.set(id,p);return{id,name:path.basename(p),size:fs.statSync(p).size}}).concat(zu?[{zu:1}]:[]));
// Ohne offene Verbindung: kurz im Hintergrund verbinden, Dateien schicken, wieder trennen
async function anFreund(l,o={}){const an=S.friends.filter(f=>net.isOn(f.id)),q=String(o.freund||'').toLowerCase().trim(),passt=f=>nm(f).toLowerCase().includes(q)||q.includes(nm(f).toLowerCase());let f=q?an.find(passt):null,v=offen().find(v=>!q||passt(v.friend));
  if(!v&&!f){if(q&&S.friends.some(passt))throw Error(nm(S.friends.find(passt))+' ist gerade offline');if(q)throw Error(o.freund+' ist nicht in GlassLink');if(!an.length)throw Error(S.friends.length?'Gerade ist kein Freund online':'Füg zuerst einen Freund in GlassLink hinzu');if(an.length>1)throw Error('An wen? Online sind '+an.map(nm).join(' und ')+'. Sag zum Beispiel: Schick das an '+nm(an[0]));f=an[0]}
  if(v&&!o.leise){v.win.show();v.win.focus();schicke(v,l);return{name:nm(v.friend)}}
  const selbst=!v;if(selbst){if(net.info.get(f.id)?.view)throw Error(nm(f)+' lässt dich nur zuschauen, nicht senden');connect(f.id,true);v=[...viewers.values()].find(x=>x.friend.id===f.id);if(!v)throw Error('Das Verbinden ging nicht');for(let i=0;i<350&&!v.on&&!v.win.isDestroyed();i++)await new Promise(r=>setTimeout(r,100));if(v.win.isDestroyed()||!v.on){if(!v.win.isDestroyed())v.win.close();throw Error(nm(f)+' antwortet nicht')}}
  try{const ok=await new Promise(r=>{v.fertig=r;v.win.once('closed',()=>r(false));schicke(v,l,true)});if(!ok)throw Error('Die Datei kam nicht an');return{name:nm(v.friend)}}finally{v.fertig=null;if(selbst&&!v.win.isDestroyed()&&!v.win.isVisible())v.win.close()}}
if(HUB&&DYNA.nimm)DYNA.nimm(anFreund,()=>offen().length>0||S.friends.some(f=>net.isOn(f.id)));
ipcMain.handle('teil',async(e,m)=>{const p=viewers.has(e.sender.id)&&sendbar.get(m.id);if(!p||!(m.b>m.a)||m.b-m.a>65536)return null;const h=await fs.promises.open(p,'r');try{const b=Buffer.alloc(m.b-m.a),r=await h.read(b,0,b.length,m.a);return b.subarray(0,r.bytesRead)}finally{await h.close()}});
ipcMain.on('engine-ready',e=>{if(!from(e,engine))return;engineReady=true;for(const[c,d]of engineQ)engine.webContents.send(c,d);engineQ=[]});
ipcMain.handle('screens',async e=>{if(!from(e,engine))return[];return(await screens()).map(s=>s.src)});
ipcMain.on('engine',async(e,m)=>{if(!from(e,engine))return;const h=hosts.get(m.sid);if(!h)return;switch(m.a){
  case'sig':net.send(h.friend,{t:'sig',sid:m.sid,...m.d});break;
  case'on':h.on=true;h.at=Date.now();clipWatch();input().postMessage(['n']);input().postMessage({poll:true});drawBanner();push();break;
  case'off':dropHost(m.sid);break;case'log':note('[mein bild]',String(m.o).slice(0,300));break;
  case'screen':{const s=(await screens())[m.i];if(s)input().postMessage(['d',...phys(s.d)]);break}
  case'clip':if(h.on&&perm(h)==='control')setClip(m.o);break;
  case'in':if(h.on&&perm(h)==='control'&&Array.isArray(m.o)&&'mrbwkx'.includes(m.o[0]))input().postMessage(m.o);break}});
ipcMain.handle('file',(e,m)=>{if(!from(e,engine))return{err:1};const h=hosts.get(m.sid),k=m.sid+m.id;if(!h?.on||perm(h)!=='control'){endFile(k,false);return{err:1}}
  try{if(m.a==='open'){if(!(m.size>=0&&m.size<=8e9)||files.size>20||files.has(k))return{err:1};fs.mkdirSync(inbox(),{recursive:true});const tmp=path.join(inbox(),crypto.randomUUID()+'.part');files.set(k,{sid:m.sid,fd:fs.openSync(tmp,'wx'),tmp,name:safeName(m.name),size:m.size,got:0});return{ok:1}}
    const x=files.get(k);if(!x)return{err:1};if(m.a==='data'){const b=Buffer.from(m.d);if((x.got+=b.length)>x.size){endFile(k,false);return{err:1}}fs.writeSync(x.fd,b);return{got:x.got}}
    if(m.a==='end'){const n=endFile(k,x.got===x.size);if(n&&banner)banner.webContents.send('file',n);return n?{done:n}:{err:1}}}catch(er){endFile(k,false);return{err:1}}});
ipcMain.handle('thumbs',e=>from(e,ui)?[...thumbs]:[]);
ipcMain.on('kick',e=>{if(from(e,banner))for(const s of[...hosts.keys()])dropHost(s,true)});

app.on('second-instance',()=>showUI());app.on('window-all-closed',()=>{});
app.on('before-quit',()=>{if(!quitting){quitting=true;for(const s of[...hosts.keys()])dropHost(s,true);net?.stop()}});
app.whenReady().then(()=>{load();autostart();Menu.setApplicationMenu(null);
  const ok=w=>from({sender:w},engine)||viewers.has(w?.id);
  session.defaultSession.setPermissionRequestHandler((w,p,cb)=>cb(ok(w)));session.defaultSession.setPermissionCheckHandler(w=>!w||ok(w));
  net=new Net(()=>S,()=>S.friends);net.on('state',push);net.on('log',m=>{note('[netz]',m);if(T)console.log(m)});net.on('msg',onMsg);
  net.on('rename',(f,n)=>{f.name=n;save();push()});
  net.on('paired',n=>{const o=S.friends.find(x=>x.id===n.id);if(o)net.unwatch(o);const f={...n,nick:o?.nick,perm:o?o.perm:'control',alt:o?[...new Set([o.secret,...(o.alt||[])])].filter(x=>x!==n.secret).slice(0,2):[]};note('[code]','verknuepft mit',n.name);for(const x of S.friends)if(x.id!==n.id&&x.name===n.name&&!net.isOn(x.id)){net.unwatch(x);S.friends=S.friends.filter(y=>y!==x)};S.friends=[...S.friends.filter(x=>x.id!==n.id),f];save();net.watch(f);setTimeout(()=>net.hello(),600);push();if(ui&&!ui.isDestroyed())ui.webContents.send('paired',f.id)});
  net.fast=()=>!!(ui&&!ui.isDestroyed()&&ui.isVisible());if(!HUB||S.setup)net.start(); // in DynaTools erst nach der Einrichtung
  powerMonitor.on('suspend',()=>net.bye());powerMonitor.on('resume',()=>{net.last.clear();push();net.cl.forEach(c=>c.reconnect())});
  let seenUi=false;setInterval(()=>{const v=net.fast();if(v&&!seenUi)net.hello();seenUi=v},1000);
  try{tray=new Tray(ico().resize({width:32,height:32}));tray.setToolTip('GlassLink');tray.on('click',showUI);
    tray.setContextMenu(Menu.buildFromTemplate([{label:'Öffnen',click:showUI},{label:'Beenden',click:()=>{quitting=true;net.stop();for(const s of[...hosts.keys()])dropHost(s,true);setTimeout(()=>app.exit(0),400)}}]))}catch{}
  if(!process.argv.includes('--hidden'))showUI()});
}
