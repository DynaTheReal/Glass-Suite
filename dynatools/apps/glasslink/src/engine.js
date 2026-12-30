// Unsichtbares Fenster: nimmt den Bildschirm auf – nur solange jemand verbunden ist.
const P=new Map();let stream=null,idx=0,count=1,info={cursor:true,excl:false},paused=false,capQ=Promise.resolve();
const lg=o=>gl.send('engine',{a:'log',sid:[...P.keys()][0],o});
const cap=(id,audio)=>navigator.mediaDevices.getUserMedia({audio:audio?{mandatory:{chromeMediaSource:'desktop'}}:false,video:{mandatory:{chromeMediaSource:'desktop',chromeMediaSourceId:id,maxWidth:2560,maxHeight:1440,maxFrameRate:60}}});
async function capture(){const l=await gl.call('screens');count=l.length||1;if(idx>=count)idx=0;let s,er;for(const f of[()=>cap(l[idx],true),()=>cap(l[idx],false),()=>navigator.mediaDevices.getUserMedia({audio:false,video:{mandatory:{chromeMediaSource:'desktop',chromeMediaSourceId:l[idx]}}})])try{s=await f();break}catch(e){er=e;lg('aufnahme ging nicht: '+e.name+' '+e.message)}
  if(!s)throw er||Error('kein Bildschirm')
  const t=s.getVideoTracks()[0];t.contentHint='motion';return s}
function stop(){stream?.getTracks().forEach(t=>t.stop());stream=null}
const say=(p,o)=>{if(p.inp?.readyState==='open')p.inp.send(JSON.stringify(o))};
const hello=p=>say(p,{perm:p.perm,n:count,i:idx,cursor:info.cursor,excl:!!info.excl,noshot:!stream&&!paused});
function swap(){return capQ=capQ.then(async()=>{const s=paused?null:await capture().catch(()=>null);const old=stream;stream=s;
  for(const p of P.values()){await p.v?.replaceTrack(s?.getVideoTracks()[0]||null);await p.a?.replaceTrack(s?.getAudioTracks()[0]||null);hello(p)}old?.getTracks().forEach(t=>t.stop())}).catch(()=>{})}
function close(sid,tell){const p=P.get(sid);if(!p)return;P.delete(sid);p.pc.close();if(tell)gl.send('engine',{a:'off',sid});if(!P.size)stop()}
async function offer(o){const sid=o.sid,pc=new RTCPeerConnection(RTC_CFG),p={pc,ice:[],sent:[],got:new Set(),perm:o.perm};P.set(sid,p);const sig=d=>{p.sent.push(d);gl.send('engine',{a:'sig',sid,d})};
  pc.onicecandidate=e=>e.candidate&&sig({ice:e.candidate.toJSON()});
  let dead;pc.onconnectionstatechange=()=>{const s=pc.connectionState;clearTimeout(dead);lg('zustand '+s);if(s==='connected'){if(!p.on){p.on=true;gl.send('engine',{a:'on',sid});gl.send('engine',{a:'screen',sid,i:idx})}}
    else if(s==='failed'||s==='closed')close(sid,true);else if(s==='disconnected')dead=setTimeout(()=>close(sid,true),6000)};
  pc.ondatachannel=e=>{const c=e.channel;if(c.label.startsWith('file:'))return file(sid,c);if(c.label==='input'){p.inp=c;c.onopen=()=>hello(p);if(c.readyState==='open')hello(p);c.onclose=()=>close(sid,true)}
    c.onmessage=m=>{let d;try{d=JSON.parse(m.data)}catch{return}if(d.clip!==undefined)return gl.send('engine',{a:'clip',sid,o:d.clip});if(d.q)return quality(p,d.q);if(d.re){lg('kein bild, starte aufnahme neu');return swap()}if(d.mon!==undefined){idx=(idx+1)%count;swap().then(()=>gl.send('engine',{a:'screen',sid,i:idx}))}else gl.send('engine',{a:'in',sid,o:d})}};
  if(!stream&&!paused){await(capQ=capQ.then(async()=>{if(!stream)stream=await capture()}).catch(e=>{p.err=String(e)}))}
  // sofort scharfes Bild statt langsam hochzuregeln
  const vi=o.offer.sdp.indexOf('m=video');await pc.setRemoteDescription({type:'offer',sdp:o.offer.sdp.slice(0,vi)+o.offer.sdp.slice(vi).replace(/(a=fmtp:\d+ (?!apt=)[^\r\n]+)/g,'$1;x-google-start-bitrate=9000')});
  const [tv,ta]=['video','audio'].map(k=>pc.getTransceivers().find(t=>t.receiver.track.kind===k));
  tv.direction='sendonly';ta.direction='sendonly';p.v=tv.sender;p.a=ta.sender;
  const caps=RTCRtpSender.getCapabilities('video').codecs,h=caps.filter(c=>c.mimeType==='video/H264');try{tv.setCodecPreferences([...h,...caps.filter(c=>c.mimeType!=='video/H264')])}catch{}
  await p.v.replaceTrack(stream?.getVideoTracks()[0]||null);await p.a.replaceTrack(stream?.getAudioTracks()[0]||null);
  await pc.setLocalDescription();
  await quality(p,'auto');
  sig({answer:pc.localDescription.toJSON()});p.ready=true;addIce(p,o.ices);for(const c of p.ice)pc.addIceCandidate(c).catch(()=>{});p.ice=[]}
const addIce=(p,l)=>{for(const c of l||[]){const k=JSON.stringify(c);if(!p.got.has(k)){p.got.add(k);p.pc.addIceCandidate(c).catch(()=>{})}}};
gl.on('sig',o=>{const q=P.get(o.sid);if(o.offer&&q){if(q.ready){addIce(q,o.ices);for(const d of q.sent)gl.send('engine',{a:'sig',sid:o.sid,d})}return} // Anfrage kam nochmal: Antwort wiederholen
  if(o.offer)return offer(o).catch(e=>{console.error(e);close(o.sid,true)});const p=P.get(o.sid);if(p&&o.ice){p.ready?p.pc.addIceCandidate(o.ice).catch(()=>{}):p.ice.push(o.ice)}});
async function quality(p,m){const q=p.v.getParameters(),e=q.encodings?.[0];if(!e)return;const h=stream?.getVideoTracks()[0]?.getSettings().height||1080;
  q.degradationPreference=m==='sharp'?'maintain-resolution':'maintain-framerate';e.maxBitrate=m==='sharp'?45e6:m==='fast'?10e6:25e6;e.maxFramerate=60;e.scaleResolutionDownBy=m==='fast'?Math.max(1,h/720):1;e.priority=e.networkPriority='high';try{await p.v.setParameters(q)}catch(x){console.error('q',x)}}
function file(sid,c){c.binaryType='arraybuffer';const id=crypto.randomUUID();let meta;try{meta=JSON.parse(c.label.slice(5))}catch{return c.close()}
  let q=gl.call('file',{a:'open',sid,id,name:meta.n,size:meta.s}).then(r=>c.send(JSON.stringify(r)));
  c.onmessage=m=>{const d=m.data;q=q.then(async()=>{const r=await gl.call('file',typeof d==='string'?{a:'end',sid,id}:{a:'data',sid,id,d});if(c.readyState==='open')c.send(JSON.stringify(r))}).catch(()=>{})};
  c.onclose=()=>{q=q.then(()=>gl.call('file',{a:'end',sid,id}))}}
gl.on('clip',o=>{const p=P.get(o.sid);if(p)say(p,{clip:o.t})});gl.on('perm',o=>{const p=P.get(o.sid);if(p){p.perm=o.perm;hello(p)}});
gl.on('close',sid=>close(sid));
gl.on('hostinfo',m=>{Object.assign(info,m);if(m.excl!==undefined&&paused!==m.excl){paused=m.excl;swap()}for(const p of P.values())hello(p)});
gl.send('engine-ready');
