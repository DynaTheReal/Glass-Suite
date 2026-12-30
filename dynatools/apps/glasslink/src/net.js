// Vermittlung ohne Konto & ohne Firebase: verschlüsselte Nachrichten über offene MQTT-Server.
const crypto=require('crypto'),{EventEmitter}=require('events'),mqtt=require('mqtt'),tls=require('tls');
const {promisify}=require('util');const scrypt=promisify(crypto.scrypt);
const BROKERS=(process.env.GL_BROKERS||'wss://broker.emqx.io:8084/mqtt,wss://broker.hivemq.com:8884/mqtt,wss://test.mosquitto.org:8081/mqtt').split(',');
const ABC='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const hmac=(k,s)=>crypto.createHmac('sha256',k).update(s).digest();
const topicOf=(k,s)=>'gl1/'+hmac(k,s).toString('hex').slice(0,40);
const newCode=()=>{let s='';for(let i=0;i<9;i++)s+=ABC[crypto.randomInt(ABC.length)];return s.replace(/(...)(?=.)/g,'$1-')};
const normCode=c=>String(c||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
function seal(key,topic,obj){const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(topic));
  const d=Buffer.concat([c.update(JSON.stringify(obj)),c.final()]);return Buffer.concat([iv,c.getAuthTag(),d])}
function open(key,topic,b){try{const c=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(0,12));c.setAAD(Buffer.from(topic));c.setAuthTag(b.subarray(12,28));
  return JSON.parse(Buffer.concat([c.update(b.subarray(28)),c.final()]))}catch{return null}}
function sharedSecret(priv,pubB64,pairKey){const pub=crypto.createPublicKey({key:Buffer.from(pubB64,'base64'),format:'der',type:'spki'});
  return Buffer.from(crypto.hkdfSync('sha256',crypto.diffieHellman({privateKey:priv,publicKey:pub}),pairKey,'glasslink-friend',32))}
const ecdh=()=>{const k=crypto.generateKeyPairSync('x25519');return{priv:k.privateKey,pub:k.publicKey.export({format:'der',type:'spki'}).toString('base64')}};

class Net extends EventEmitter{
  constructor(me,friends){super();this.me=me;this.friends=friends;this.cl=[];this.subs=new Map();this.seen=new Map();this.last=new Map();this.info=new Map();this.code='';}
  start(){
    let ca;try{ca=[...tls.getCACertificates('default'),...tls.getCACertificates('system')]}catch{}   // Virenscanner mit eigenem Zertifikat (Norton)
    for(const url of BROKERS){const c=mqtt.connect(url,{clientId:'gl'+crypto.randomBytes(8).toString('hex'),keepalive:12,reconnectPeriod:2000,connectTimeout:10000,queueQoSZero:false,resubscribe:false,wsOptions:ca&&url.startsWith('wss')?{ca}:{}});
      c.on('connect',()=>{const t=[...this.subs.keys()];if(t.length)c.subscribe(t,{qos:1},()=>{this.hello();for(const d of[1000,3000,6000])setTimeout(()=>this.hello(),d)});this.emit('log','verbunden '+url);this.emit('state')});
      c.on('close',()=>this.emit('state'));c.on('error',e=>this.emit('log',url+' '+e.message));
      c.on('message',(t,b)=>{if(b.length<200000)this.recv(t,b)});this.cl.push(c)}
    for(const f of this.friends())this.watch(f);
    this.rotate();
    let tick=0;this.timer=setInterval(()=>{tick++; // Fenster offen: alle 5 s nachfragen, sonst alle 15 s
      if(this.fast()||tick%3===0)this.hello();const n=Date.now();for(const[k,v]of this.seen)if(n-v>3e5)this.seen.delete(k);
      const on=this.friends().map(f=>this.isOn(f.id)).join();if(on!==this.onSig){this.onSig=on;this.emit('state')}},5000);
  }
  fast(){return false}
  bye(){for(const f of this.friends())this.send(f,{t:'bye'})}
  online(){return this.cl.some(c=>c.connected)}
  isOn(id){return Date.now()-(this.last.get(id)||0)<((this.info.get(id)?.v||20)>20?33000:62000)}
  sub(t,key,fn){this.subs.set(t,{key,fn});for(const c of this.cl)if(c.connected)c.subscribe(t,{qos:1})}
  unsub(t){this.subs.delete(t);for(const c of this.cl)if(c.connected)c.unsubscribe(t)}
  pub(t,key,obj,id){const b=seal(key,t,{...obj,_:id||crypto.randomBytes(9).toString('base64')});for(const c of this.cl)if(c.connected)c.publish(t,b,{qos:1})}
  recv(t,b){const s=this.subs.get(t);if(!s)return;const o=open(s.key,t,b);if(!o||this.seen.has(o._))return;this.seen.set(o._,Date.now());s.fn(o)}
  keys(f){return[f.secret,...(f.alt||[])].map(s=>Buffer.from(s,'base64'))}
  watch(f){for(const k of this.keys(f))this.sub(topicOf(k,'to:'+this.me().id),k,o=>this.onFriend(f.id,o))}
  unwatch(f){for(const k of this.keys(f))this.unsub(topicOf(k,'to:'+this.me().id));this.last.delete(f.id);this.info.delete(f.id)}
  send(f,o){const id=crypto.randomBytes(9).toString('base64');for(const k of this.keys(f))this.pub(topicOf(k,'to:'+f.id),k,o,id)}
  hello(ack){const m=this.me();for(const f of this.friends())this.send(f,{t:'hi',name:m.name,v:21,ok:!!(m.reachable&&f.perm!=='off'),view:f.perm==='view',ack:!!ack})}
  onFriend(id,o){const f=this.friends().find(x=>x.id===id);if(!f)return;
    if(o.t==='bye'){this.last.delete(id);this.emit('state');return}
    this.last.set(id,Date.now());
    if(o.t==='hi'){this.info.set(id,{ok:o.ok,view:!!o.view,v:o.v||20});if(o.name&&o.name!==f.name)this.emit('rename',f,String(o.name).slice(0,40));
      if(!o.ack){const m=this.me();this.send(f,{t:'hi',name:m.name,v:21,ok:!!(m.reachable&&f.perm!=='off'),view:f.perm==='view',ack:true})}this.emit('state')}
    else this.emit('msg',f,o)}
  async rotate(){ // neuer Einmal-Code
    const code=newCode(),old=this.hostTopic;const k=await scrypt(normCode(code),'glasslink-pair-v1',32,{N:32768,r:8,maxmem:7e7});
    const th=topicOf(k,'host'),tj=topicOf(k,'join');let done=null;
    this.sub(th,k,o=>{if(o.t!=='join'||!o.id||!o.pub||o.id===this.me().id)return;
      if(done){if(done.id===o.id&&done.pub===o.pub)this.pub(tj,k,done.reply);return}
      const e=ecdh();let s;try{s=sharedSecret(e.priv,o.pub,k)}catch{return}
      const m=this.me();done={id:o.id,pub:o.pub,reply:{t:'ok',id:m.id,name:m.name,pub:e.pub,for:o.id}};
      this.pub(tj,k,done.reply);this.emit('paired',{id:String(o.id),name:String(o.name||'PC').slice(0,40),secret:s.toString('base64')},false);
      this.rotate()});
    if(old)setTimeout(()=>this.unsub(old),30000);
    this.hostTopic=th;this.code=code;this.emit('state')}
  async join(input){const c=normCode(input);if(c.length!==9)throw Error('Der Code hat 9 Zeichen.');
    if(c===normCode(this.code))throw Error('Das ist dein eigener Code.');
    if(!this.online())throw Error('Kein Internet.');
    const k=await scrypt(c,'glasslink-pair-v1',32,{N:32768,r:8,maxmem:7e7}),th=topicOf(k,'host'),tj=topicOf(k,'join'),e=ecdh(),m=this.me();
    return new Promise((res,rej)=>{let n=0;
      const end=()=>{clearInterval(iv);this.unsub(tj)};
      this.sub(tj,k,o=>{if(o.t!=='ok'||o.for!==m.id)return;let s;try{s=sharedSecret(e.priv,o.pub,k)}catch{return}end();
        const f={id:String(o.id),name:String(o.name||'PC').slice(0,40),secret:s.toString('base64')};this.emit('paired',f,true);res(f)});
      const go=()=>{if(++n>9){end();rej(Error('Code nicht gefunden. Ist die App beim Freund offen?'))}else this.pub(th,k,{t:'join',id:m.id,name:m.name,pub:e.pub})};
      const iv=setInterval(go,1300);setTimeout(go,150)})}
  stop(){this.bye();clearInterval(this.timer);setTimeout(()=>this.cl.forEach(c=>c.end(true)),250)}
}
module.exports={Net,normCode};
