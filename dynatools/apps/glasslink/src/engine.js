// Unsichtbares Fenster: nimmt den Bildschirm auf – nur solange jemand verbunden ist.
const P=new Map();let stream=null,idx=0,count=1,info={cursor:true,excl:false},paused=false,capQ=Promise.resolve();
const lg=o=>gl.send('engine',{a:'log',sid:[...P.keys()][0],o});
const cap=(id,audio)=>navigator.mediaDevices.getUserMedia({audio:audio?{mandatory:{chromeMediaSource:'desktop'}}:false,video:{mandatory:{chromeMediaSource:'desktop',chromeMediaSourceId:id,maxWidth:AUFN[klasse][0],maxHeight:AUFN[klasse][1],maxFrameRate:AUFN[klasse][2]}}});
async function capture(){const l=await gl.call('screens');count=l.length||1;if(idx>=count)idx=0;let s,er;for(const f of[()=>cap(l[idx],true),()=>cap(l[idx],false),()=>navigator.mediaDevices.getUserMedia({audio:false,video:{mandatory:{chromeMediaSource:'desktop',chromeMediaSourceId:l[idx]}}})])try{s=await f();break}catch(e){er=e;lg('aufnahme ging nicht: '+e.name+' '+e.message)}
  if(!s)throw er||Error('kein Bildschirm')
  const t=s.getVideoTracks()[0];t.contentHint='motion';return s}
function stop(){stream?.getTracks().forEach(t=>t.stop());stream=null}
const say=(p,o)=>{if(p.inp?.readyState==='open')p.inp.send(JSON.stringify(o))};
const hello=p=>say(p,{perm:p.perm,n:count,i:idx,cursor:info.cursor,excl:!!info.excl,noshot:!stream&&!paused});
function swap(vorher){return capQ=capQ.then(async()=>{if(vorher){stream?.getTracks().forEach(t=>t.stop())} // andere Größe: Chromium nimmt sonst einfach die alte Aufnahme weiter
  const s=paused?null:await capture().catch(()=>null);const old=stream;stream=s;
  for(const p of P.values()){await p.v?.replaceTrack(s?.getVideoTracks()[0]||null);await p.a?.replaceTrack(s?.getAudioTracks()[0]||null);await quality(p,p.q||'auto');hello(p)}old?.getTracks().forEach(t=>t.stop())}).catch(()=>{})}
function close(sid,tell){const p=P.get(sid);if(!p)return;P.delete(sid);p.pc.close();if(tell)gl.send('engine',{a:'off',sid});if(!P.size){stop();klasse=0}}
async function offer(o){const sid=o.sid,pc=new RTCPeerConnection(RTC_CFG),p={pc,ice:[],sent:[],got:new Set(),perm:o.perm};P.set(sid,p);const sig=d=>{p.sent.push(d);gl.send('engine',{a:'sig',sid,d})};
  pc.onicecandidate=e=>e.candidate&&sig({ice:e.candidate.toJSON()});
  let dead;pc.onconnectionstatechange=()=>{const s=pc.connectionState;clearTimeout(dead);lg('zustand '+s);if(s==='connected'){if(!p.on){p.on=true;gl.send('engine',{a:'on',sid});gl.send('engine',{a:'screen',sid,i:idx})}}
    else if(s==='failed'||s==='closed')close(sid,true);else if(s==='disconnected')dead=setTimeout(()=>close(sid,true),6000)};
  pc.ondatachannel=e=>{const c=e.channel;if(c.label.startsWith('file:'))return file(sid,c);if(c.label==='input'){p.inp=c;c.onopen=()=>hello(p);if(c.readyState==='open')hello(p);c.onclose=()=>close(sid,true)}
    c.onmessage=m=>{let d;try{d=JSON.parse(m.data)}catch{return}if(d.p){if(d.r!=null){p.ping=d.r;p.pingAt=Date.now()}return say(p,{p:d.p})}if(d.clip!==undefined)return gl.send('engine',{a:'clip',sid,o:d.clip});if(d.q){if(d.q==='auto'&&p.q==='auto')return;return quality(p,d.q)}if(d.re){lg('kein bild, starte aufnahme neu');return swap()}if(d.mon!==undefined){idx=(idx+1)%count;swap().then(()=>gl.send('engine',{a:'screen',sid,i:idx}))}else gl.send('engine',{a:'in',sid,o:d})}};
  // Die Aufnahme braucht manchmal Sekunden. Darum erst antworten und verbinden, das Bild kommt dazu, sobald es da ist.
  const auf=stream||paused?null:(capQ=capQ.then(async()=>{if(!stream)stream=await capture()}).catch(e=>{p.err=String(e);lg('aufnahme: '+e)}));
  // sofort scharfes Bild statt langsam hochzuregeln
  const vi=o.offer.sdp.indexOf('m=video');await pc.setRemoteDescription({type:'offer',sdp:o.offer.sdp.slice(0,vi)+o.offer.sdp.slice(vi).replace(/(a=fmtp:\d+ (?!apt=)[^\r\n]+)/g,'$1;x-google-start-bitrate=1200')});
  const [tv,ta]=['video','audio'].map(k=>pc.getTransceivers().find(t=>t.receiver.track.kind===k));
  tv.direction='sendonly';ta.direction='sendonly';p.v=tv.sender;p.a=ta.sender;
  const caps=RTCRtpSender.getCapabilities('video').codecs,h=caps.filter(c=>c.mimeType==='video/H264');try{tv.setCodecPreferences([...h,...caps.filter(c=>c.mimeType!=='video/H264')])}catch{}
  await p.v.replaceTrack(stream?.getVideoTracks()[0]||null);await p.a.replaceTrack(stream?.getAudioTracks()[0]||null);
  await pc.setLocalDescription();
  await quality(p,'auto');if(auf)auf.then(async()=>{if(P.get(sid)!==p||!stream)return;await p.v.replaceTrack(stream.getVideoTracks()[0]||null);await p.a.replaceTrack(stream.getAudioTracks()[0]||null);await quality(p,p.q||'auto');hello(p)});
  sig({answer:pc.localDescription.toJSON()});p.ready=true;addIce(p,o.ices);for(const c of p.ice)pc.addIceCandidate(c).catch(()=>{});p.ice=[]}
const addIce=(p,l)=>{for(const c of l||[]){const k=JSON.stringify(c);if(!p.got.has(k)){p.got.add(k);p.pc.addIceCandidate(c).catch(()=>{})}}};
gl.on('sig',o=>{const q=P.get(o.sid);if(o.offer&&q){if(q.ready){addIce(q,o.ices);for(const d of q.sent)gl.send('engine',{a:'sig',sid:o.sid,d})}return} // Anfrage kam nochmal: Antwort wiederholen
  if(o.offer)return offer(o).catch(e=>{console.error(e);close(o.sid,true)});const p=P.get(o.sid);if(p&&o.ice){p.ready?p.pc.addIceCandidate(o.ice).catch(()=>{}):p.ice.push(o.ice)}});
// ---- Regler: startet klein und schickt nur so viel, wie Leitung und PC wirklich schaffen. Verzögerung ist schlimmer als ein kleineres Bild.
// Stufe: [Höhe, Bilder pro Sekunde, ab so viel Mbit]
const STUFEN=[[432,20,0],[540,30,.7],[720,30,1.4],[900,30,2.8],[900,60,4.2],[1080,60,6.5],[1440,60,13]],AUFN=[[1280,720,30],[1920,1080,60],[2560,1440,60]];let klasse=0,klasseAt=0;
const jetztKlasse=()=>{let n=0;for(const p of P.values())n=Math.max(n,p.q==='sharp'?2:(STUFEN[p.st||0][0]>1080?2:STUFEN[p.st||0][0]>720||STUFEN[p.st||0][1]>30?1:0));return n};
async function quality(p,m){if(m!==p.q){p.q=m;p.sig=''}if(p.B==null){p.B=1.6;p.st=2;p.cpuMax=STUFEN.length-1}const q=p.v.getParameters(),e=q.encodings?.[0];if(!e)return;const h=stream?.getVideoTracks()[0]?.getSettings().height||1080,[z,f]=STUFEN[p.st],sch=m==='sharp',o={b:Math.round(p.B*1e6),s:sch?1:Math.max(1,h/z),f:sch?(p.B<3?12:30):f},sig=JSON.stringify([Math.round(Math.log(p.B)*12),o.s,o.f,h]);if(sig===p.sig)return;p.sig=sig;
  q.degradationPreference=sch?'maintain-resolution':'maintain-framerate';e.maxBitrate=o.b;e.maxFramerate=o.f;e.scaleResolutionDownBy=o.s;e.priority=e.networkPriority='high';try{await p.v.setParameters(q)}catch(x){p.sig='';console.error('q',x)}}
let tick=performance.now(),haenger=0;setInterval(()=>{const n=performance.now();haenger=Math.max(haenger*.8,n-tick-100);tick=n},100);
async function messen(){const hang=haenger;for(const[sid,p]of P){if(!p.on||p.pc.connectionState!=='connected'||!p.v)continue;const o={};let paar=null,k={};(await p.pc.getStats()).forEach(s=>{if(s.type==='outbound-rtp'&&s.kind==='video')o.v=s;if(s.type==='remote-inbound-rtp'&&s.kind==='video')o.r=s;if(s.type==='media-source'&&s.kind==='video')o.m=s;if(s.type==='candidate-pair'&&s.nominated&&(!paar||s.bytesSent>paar.bytesSent))paar=s;if(s.type.endsWith('-candidate'))k[s.id]=s});if(!o.v)continue;
  const a=p.alt||{},dt=(o.v.timestamp-(a.ts||o.v.timestamp))/1000,fr=o.v.framesEncoded-(a.fr||0),enc=fr>0?(o.v.totalEncodeTime-(a.te||0))/fr*1000:0,war=((o.v.totalPacketSendDelay||0)-(a.sd||0))/Math.max(1,o.v.packetsSent-(a.ps||0))*1000,fps=dt>0?fr/dt:0,mb=dt>0?(o.v.bytesSent-(a.by||0))*8/dt/1e6:0,frei=(paar?.availableOutgoingBitrate||0)/1e6,ver=o.r?.fractionLost||0;
  p.alt={ts:o.v.timestamp,fr:o.v.framesEncoded,te:o.v.totalEncodeTime,sd:o.v.totalPacketSendDelay||0,ps:o.v.packetsSent,by:o.v.bytesSent};if(!dt)continue;
  // Laufzeit: was der Zuschauer selbst gestoppt hat, sonst was WebRTC meldet
  const rtt=p.ping&&Date.now()-p.pingAt<3000?p.ping:(o.r?.roundTripTime||paar?.currentRoundTripTime||0)*1000;if(rtt)p.basis=Math.min(p.basis||1e9,rtt);const spaet=rtt-(p.basis||0),still=p.pingAt&&Date.now()-p.pingAt>2500;
  const [,sf]=STUFEN[p.st],stau=spaet>110||ver>.07||war>90||still,cpu=enc>620/sf||hang>160||o.v.qualityLimitationReason==='cpu'||(o.m&&o.m.framesPerSecond!=null&&o.m.framesPerSecond<sf*.45&&fps<sf*.45);const n=Date.now();
  if(stau){if(n>(p.ruhe||0)){p.B=Math.max(.3,Math.min(p.B,mb>.1?mb:p.B)*(spaet>600||still?.45:.65));p.ruhe=n+2500;p.hoch=n+6000;p.deckel=p.B*1.5}}
  else if(n>(p.hoch||0)){const nutzt=mb>p.B*.55||p.B<2.5;if(nutzt||p.B<8)p.B=Math.min(16,p.B*(!nutzt||p.deckel&&p.B>p.deckel?1.04:1.16));p.hoch=n+1000}
  p.cpuN=cpu?(p.cpuN||0)+1:0;if(p.cpuN>=3&&p.st>0){p.cpuMax=p.st-1;p.cpuN=0;p.cpuP=Math.min(240000,(p.cpuP||20000)*2);p.cpuAt=n+p.cpuP}else if(p.cpuMax<STUFEN.length-1&&!cpu&&n>(p.cpuAt||0)){p.cpuMax++;p.cpuAt=n+15000}
  const echt=frei>.2?Math.min(p.B,Math.max(frei,mb)*1.3):p.B;let z=0;STUFEN.forEach((x,i)=>{if(echt>=x[2]*(i>p.st?1.12:1))z=i});p.st=Math.min(z,p.cpuMax,p.q==='fast'?2:9);await quality(p,p.q||'auto');
  if((p.nr=(p.nr||0)+1)%5===1){const L=k[paar?.localCandidateId]||{},R=k[paar?.remoteCandidateId]||{},t=`${o.v.frameHeight||'?'}p ${fps.toFixed(0)} FPS (Aufnahme ${o.m?.framesPerSecond??'?'}), ${mb.toFixed(1)} von ${p.B.toFixed(1)} Mbit, frei ${frei.toFixed(1)}, ${rtt.toFixed(0)} ms, Verlust ${(ver*100).toFixed(1)} %, Encoder ${o.v.encoderImplementation||'?'} ${enc.toFixed(1)} ms, Warten ${war.toFixed(0)} ms, Hänger ${hang.toFixed(0)} ms, Stufe ${p.st}/${p.cpuMax}/${klasse}, Grenze ${o.v.qualityLimitationReason}, Weg ${L.candidateType}/${R.candidateType} ${L.protocol||''}`;lg(t);say(p,{mess:t})}}
  // Kleines Bild? Dann auch nur klein aufnehmen, das spart am meisten Rechenleistung
  const w=jetztKlasse();if(stream&&w!==klasse&&Date.now()-klasseAt>(w<klasse?8000:15000)){klasse=w;klasseAt=Date.now();swap(true)}}
setInterval(()=>messen().catch(()=>{}),1000);
function file(sid,c){c.binaryType='arraybuffer';const id=crypto.randomUUID();let meta;try{meta=JSON.parse(c.label.slice(5))}catch{return c.close()}
  let q=gl.call('file',{a:'open',sid,id,name:meta.n,size:meta.s}).then(r=>c.send(JSON.stringify(r)));
  c.onmessage=m=>{const d=m.data;q=q.then(async()=>{const r=await gl.call('file',typeof d==='string'?{a:'end',sid,id}:{a:'data',sid,id,d});if(c.readyState==='open')c.send(JSON.stringify(r))}).catch(()=>{})};
  c.onclose=()=>{q=q.then(()=>gl.call('file',{a:'end',sid,id}))}}
gl.on('clip',o=>{const p=P.get(o.sid);if(p)say(p,{clip:o.t})});gl.on('perm',o=>{const p=P.get(o.sid);if(p){p.perm=o.perm;hello(p)}});
gl.on('close',sid=>close(sid));
gl.on('hostinfo',m=>{Object.assign(info,m);if(m.excl!==undefined&&paused!==m.excl){paused=m.excl;swap()}for(const p of P.values())hello(p)});
gl.send('engine-ready');
