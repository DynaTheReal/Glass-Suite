const $=i=>document.getElementById(i),q=new URLSearchParams(location.search),A=(a,d)=>gl.send('viewer',{a,d});
document.documentElement.dataset.t=q.get('t');const name=q.get('n'),EXIT={X:'Strg + Shift + X',F10:'Strg + Shift + F10',Ende:'Strg + Shift + Ende'}[q.get('x')];$('n').textContent=name;
const v=$('v');const oldPeer=!!q.get('old');let mine=[],answered=false,rs,pic;let pc,inp,mv,sid,ice=[],ready=false,live=false,full=false,rel=false,seq=0,tries=0,wd,ended=false,last=[.5,.5],excl=false,look=false;
let relT=0;const over=(t,again)=>{$('over').classList.toggle('hide',!t);$('ot').textContent=t||'';$('ring').classList.toggle('hide',!!again);$('re').classList.toggle('hide',!again);v.classList.toggle('live',!t)};
// Eigene Laufzeit-Messung: so merkt der andere PC sofort, wenn es sich staut
let lauf=null;setInterval(()=>{if(live&&inp?.readyState==='open'&&inp.bufferedAmount<2000)tx({p:Math.round(performance.now()*10)/10,r:lauf==null?undefined:Math.round(lauf)})},500);
const tx=o=>{if(inp?.readyState==='open')inp.send(JSON.stringify(o))};
function kill(){clearTimeout(wd);clearTimeout(rs);clearInterval(pic);if(live)A('live',false);live=false;if(pc){pc.onconnectionstatechange=null;pc.close();pc=null}unlock()}
async function start(){kill();ended=false;over(tries?'Verbinde neu …':'Verbinde mit '+name+' …');ready=false;answered=false;mine=[];ice=[];seq=0;sid=crypto.randomUUID();const id=sid,t0=Date.now();
  const p=pc=new RTCPeerConnection(RTC_CFG);const ms=new MediaStream();v.srcObject=ms;
  p.addTransceiver('video',{direction:'recvonly'});p.addTransceiver('audio',{direction:'recvonly'});
  inp=p.createDataChannel('input');mv=p.createDataChannel('move',{ordered:false,maxRetransmits:0});
  inp.onmessage=e=>{const d=JSON.parse(e.data);if(d.p){lauf=performance.now()-d.p;return}if(d.mess)return A('log','drüben: '+d.mess);if(d.clip!==undefined)return A('clip',d.clip);if(d.perm){look=d.perm==='view';document.body.classList.toggle('look',look);['file','keys'].forEach(i=>$(i).classList.toggle('hide',look))}$('mon').classList.toggle('hide',!(d.n>1));clearTimeout(relT);if(d.cursor===false)relT=setTimeout(()=>setRel(true),900);else setRel(false);if(d.excl!==excl){excl=d.excl;if(live)over(excl?'Dort läuft ein Spiel im echten Vollbild. Stell es im Spiel auf „Windowed Fullscreen“ (randlos).':'')}};
  p.ontrack=e=>{ms.addTrack(e.track);try{e.receiver.jitterBufferTarget=0;e.receiver.playoutDelayHint=0}catch{}v.play().catch(()=>{})};
  p.onicecandidate=e=>{if(e.candidate){mine.push(e.candidate.toJSON());A('sig',{sid:id,ice:e.candidate.toJSON()})}};
  let lost;p.onconnectionstatechange=()=>{clearTimeout(lost);const s=p.connectionState;A('log','zustand '+s);if(s==='connected'){clearTimeout(rs);A('log','verbunden nach '+((Date.now()-t0)/1000).toFixed(1)+' s');frames();clearTimeout(wd);live=true;A('live',true);tries=0;over('');setTimeout(()=>{setQ(ql);shot()},1200)}else if(s==='failed')retry();else if(s==='disconnected')lost=setTimeout(retry,3500)};
  await p.setLocalDescription();const ask=()=>A('sig',{sid:id,offer:p.localDescription.toJSON(),ices:mine});ask();
  if(!oldPeer){let n=0;const nochmal=()=>{if(pc!==p||live)return;if(!answered||n%2)ask();rs=setTimeout(nochmal,++n<4?800:2000)};rs=setTimeout(nochmal,700)} // geht eine Nachricht verloren, wird nochmal gefragt
  wd=setTimeout(()=>{if(answered&&pc===p&&!live){over('Gleich da …');wd=setTimeout(retry,12000)}else retry()},12000)}
function retry(){const a=!!answered;A('log','abbruch, antwort='+a);kill();if(ended)return;if(++tries>2){tries=0;fail(a?name+' antwortet, aber ein Router oder Virenschutz blockiert die direkte Verbindung.':name+' antwortet nicht. Ist der PC an und GlassLink dort offen (Version 2.1)?')}else start()}
// verbunden, aber kein Bild? Dann die Aufnahme beim anderen PC neu starten lassen
function frames(){let n=0;clearInterval(pic);pic=setInterval(()=>{if(!live)return;if(v.videoWidth>0&&v.currentTime>0){clearInterval(pic);if(!excl)over('');return}if(excl)return;n++;if(n===1)over('Verbunden, warte auf das Bild …');if(n%5===3)tx({re:1});if(n===14)over('Verbunden, aber '+name+' kann seinen Bildschirm gerade nicht zeigen. Dort GlassLink einmal beenden und neu öffnen.',true)},1000)}
function fail(t){ended=true;kill();if(full)A('full');over(t,true)}
gl.on('again',()=>{if(ended){tries=0;start()}});const si=new Set(),seenIce=c=>{const k=sid+JSON.stringify(c);if(si.has(k))return true;si.add(k);return false};
gl.on('sig',async o=>{if(o.sid!==sid||!pc)return;if(o.t==='deny')return fail(name+' hat das Steuern ausgeschaltet.');if(o.t==='end')return fail(name+' hat die Verbindung getrennt.');
  try{if(o.answer){if(answered){if(answered!==o.answer.sdp&&!live)start();return}answered=o.answer.sdp;await pc.setRemoteDescription(o.answer);ready=true;for(const c of ice)pc?.addIceCandidate(c).catch(()=>{});ice=[]}else if(o.ice&&!seenIce(o.ice))ready?pc.addIceCandidate(o.ice).catch(()=>{}):ice.push(o.ice)}catch(e){console.error(e)}});
// ---- Maus
function pos(e){const r=v.getBoundingClientRect(),W=v.videoWidth||16,H=v.videoHeight||9,s=Math.min(r.width/W,r.height/H),w=W*s,h=H*s;const c=n=>Math.min(1,Math.max(0,n));
  return last=[c((e.clientX-r.left-(r.width-w)/2)/w),c((e.clientY-r.top-(r.height-h)/2)/h)].map(n=>+n.toFixed(5))}
const locked=()=>document.pointerLockElement===v;function lockP(){if(rel&&full&&live&&!locked())v.requestPointerLock({unadjustedMovement:true})?.catch?.(()=>v.requestPointerLock()?.catch?.(()=>{}))}
function unlock(){if(locked())document.exitPointerLock()}
function setRel(r){if(r===rel)return;rel=r;r?lockP():unlock()}
v.addEventListener('pointermove',e=>{if(!live)return;if(full&&!locked()){const top=e.clientY<3;if(top)$('bar').classList.add('peek');else if(e.clientY>70)$('bar').classList.remove('peek')}
  if(locked()){if(e.movementX||e.movementY)tx(['r',e.movementX,e.movementY]);return}
  if(mv?.readyState==='open')mv.send(JSON.stringify(['m',...pos(e),++seq]))});
const btn=(e,d)=>{if(!live)return;e.preventDefault();if(d){lockP();if(!locked())try{v.setPointerCapture(1)}catch{}}tx(locked()?['b',e.button,d]:['b',e.button,d,...pos(e),++seq])};
v.addEventListener('mousedown',e=>btn(e,1));addEventListener('mouseup',e=>{if(e.target===v)btn(e,0);else if(live&&!e.target.closest?.('#bar'))tx(['b',e.button,0])});
addEventListener('contextmenu',e=>e.preventDefault());addEventListener('auxclick',e=>e.preventDefault());
let wx=0,wy=0;v.addEventListener('wheel',e=>{e.preventDefault();if(!live)return;const k=e.deltaMode===1?40:1.2;wx+=e.deltaX*k;wy-=e.deltaY*k;const x=Math.trunc(wx),y=Math.trunc(wy);wx-=x;wy-=y;if(x||y)tx(['w',x,y])},{passive:false});
// ---- Tastatur (Fenster); im Vollbild liefert Windows die Tasten direkt
const held=new Set();function key(e,d){e.preventDefault();e.stopPropagation();if(d&&full&&e.ctrlKey&&e.shiftKey&&e.code==={X:'KeyX',F10:'F10',Ende:'End'}[q.get('x')]){A('full');return}
  const s=SC[e.code];if(!live||!s)return;d?held.add(e.code):held.delete(e.code);tx(['k',s[0],s[1],d])}
addEventListener('keydown',e=>key(e,1),true);addEventListener('keyup',e=>key(e,0),true);
gl.on('key',k=>live&&tx(['k',...k]));const release=()=>{held.clear();tx(['x'])};gl.on('release',release);addEventListener('blur',release);
// ---- Leiste
let tt;gl.on('full',f=>{full=f;document.body.classList.toggle('fs',f);$('bar').classList.remove('peek');$('ft').textContent=f?'Vollbild verlassen':'Vollbild';if(f){$('tip').textContent='Verlassen mit '+EXIT;$('tip').classList.add('show');clearTimeout(tt);tt=setTimeout(()=>$('tip').classList.remove('show'),4500);lockP()}else{$('tip').classList.remove('show');unlock()}release()});
const click=(i,f)=>$(i).onclick=()=>{f();$(i).blur()};click('full',()=>A('full'));click('x',()=>A('close'));click('min',()=>A('min'));click('max',()=>A('max'));click('mon',()=>tx({mon:1}));click('snd',()=>{v.muted=!v.muted;$('wave').style.opacity=v.muted?0:1});click('re',()=>{tries=0;start()});
gl.on('clip',t=>tx({clip:t}));
// ---- Vorschaubild fürs Hauptfenster (bleibt nur im Arbeitsspeicher)
function shot(){if(!live||!v.videoWidth)return;const c=document.createElement('canvas');c.width=960;c.height=Math.round(960*v.videoHeight/v.videoWidth);c.getContext('2d').drawImage(v,0,0,c.width,c.height);A('thumb',c.toDataURL('image/jpeg',.72))}setInterval(shot,20000);
// ---- Menüs
let ql='auto';try{ql=localStorage.q||'auto'}catch{}const Q={auto:['Automatisch','Beste Mischung'],sharp:['Scharf','Für Text und Desktop'],fast:['Flüssig','Für langsames Internet']};
function setQ(q){ql=q;try{localStorage.q=q}catch{}tx({q});$('pq').replaceChildren(...Object.entries(Q).map(([k,[a,b]])=>{const e=document.createElement('button'),s=document.createElement('span'),m=document.createElement('small');m.textContent=b;s.append(a,document.createElement('br'),m);e.append(s);if(k===q)e.className='c';e.onclick=()=>{setQ(k);pops()};return e}))}
const combo=(...k)=>{for(const c of k)tx(['k',...SC[c],1]);for(const c of k.reverse())tx(['k',...SC[c],0])};
$('pk').replaceChildren(...[['Windows-Taste',['MetaLeft']],['Fenster wechseln',['AltLeft','Tab']],['Desktop zeigen',['MetaLeft','KeyD']],['Task-Manager',['ControlLeft','ShiftLeft','Escape']]].map(([t,k])=>{const e=document.createElement('button');e.textContent=t;e.onclick=()=>{combo(...k);pops()};return e}));
const pops=o=>['pk','pq'].forEach(i=>$(i).classList.toggle('hide',i!==o||!$(i).classList.contains('hide')));click('keys',()=>pops('pk'));click('qual',()=>pops('pq'));v.addEventListener('mousedown',()=>pops());
// ---- Dateien schicken
let fq=Promise.resolve(),th;const note=(t,p)=>{$('tr').classList.remove('hide');$('tn').textContent=t;$('tb').style.width=p+'%';clearTimeout(th);if(p>=100||p===0)th=setTimeout(()=>$('tr').classList.add('hide'),4000)};
function sendFiles(l,zu){let ok=true;for(const f of l)fq=fq.then(()=>sendFile(f)).catch(()=>{ok=false;note(f.name+' konnte nicht geschickt werden.',0)});if(zu)fq=fq.then(()=>A('fertig',ok))}
function sendFile(f){return new Promise((ok,no)=>{if(!live||look)return no();const c=pc.createDataChannel('file:'+JSON.stringify({n:f.name.slice(-150),s:f.size}));c.binaryType='arraybuffer';let off=0,got=0,busy=false,ended=false,go=false;
  const pump=async()=>{if(!go||busy||ended||c.readyState!=='open')return;busy=true;try{while(off<f.size&&off-got<393216&&c.readyState==='open'){const b=await f.slice(off,off+16384).arrayBuffer();c.send(b);off+=b.byteLength}if(off>=f.size&&!ended){ended=true;c.send('end')}}catch{c.close();no()}busy=false};
  c.onmessage=e=>{const r=JSON.parse(e.data);if(r.err){c.close();return no()}if(r.done){note(f.name+' ist angekommen.',100);c.close();return ok()}go=true;if(r.got)got=r.got;note(f.name+' wird geschickt',Math.min(99,Math.max(1,got/(f.size||1)*100)));pump()};c.onopen=pump;c.onclose=no})}
gl.on('schick',l=>sendFiles(l.filter(f=>!f.zu).map(f=>({name:f.name,size:f.size,slice:(a,b)=>({arrayBuffer:async()=>{const d=await gl.call('teil',{id:f.id,a,b:Math.min(b,f.size)});if(!d)throw 0;return d.buffer.byteLength===d.byteLength?d.buffer:d.slice().buffer}})})),l.some(f=>f.zu)));
click('file',()=>$('fi').click());$('fi').onchange=e=>{sendFiles([...e.target.files]);e.target.value=''};
let dt;addEventListener('dragover',e=>{e.preventDefault();if(!live||look)return;$('drop').classList.remove('hide');clearTimeout(dt);dt=setTimeout(()=>$('drop').classList.add('hide'),250)});addEventListener('drop',e=>{e.preventDefault();$('drop').classList.add('hide');sendFiles([...e.dataTransfer.files])});
let sn=0;setInterval(async()=>{if(!live||!pc)return $('stat').textContent='';let f=0,r=null,w='';(await pc.getStats()).forEach(s=>{if(s.type==='inbound-rtp'&&s.kind==='video'){f=s.framesPerSecond||0;w=s.frameHeight?s.frameHeight+'p':''}if(s.type==='candidate-pair'&&s.nominated&&s.currentRoundTripTime!=null)r=s.currentRoundTripTime});
  if(live&&++sn%10===1)A('log',`kommt an: ${w} ${Math.round(f)} FPS, ${r!=null?Math.round(r*1000):'?'} ms`);$('stat').textContent=[look&&'Nur zuschauen',w,Math.round(f)+' FPS',r!=null&&Math.max(1,Math.round(r*1000))+' ms'].filter(Boolean).join('   ')},1000);
start();
