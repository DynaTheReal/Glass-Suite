// Eigener Prozess auf dem PC, der gesteuert wird: führt Maus/Tastatur aus.
const port=process.parentPort;let H;
if(process.platform!=='win32'){const fs=require('fs');H={op:o=>process.env.GL_INLOG&&fs.appendFileSync(process.env.GL_INLOG,JSON.stringify(o)+'\n'),poll(){}}}
else H=win();
port.on('message',e=>{const d=e.data;if(d.poll!==undefined)H.poll(d.poll);else H.op(d)});
function win(){
  const {koffi,u,SendInput,MAGIC}=require('./win');const sh=koffi.load('shell32.dll');
  const Metrics=u.func('int __stdcall GetSystemMetrics(int i)'),CursorInfo=u.func('int __stdcall GetCursorInfo(void *p)'),
    Fg=u.func('intptr_t __stdcall GetForegroundWindow()'),ClassName=u.func('int __stdcall GetClassNameW(intptr_t h, void *b, int n)'),
    GetL=u.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t h,int i)'),SetL=u.func('intptr_t __stdcall SetWindowLongPtrW(intptr_t h,int i,intptr_t v)'),
    SetPos=u.func('int __stdcall SetWindowPos(intptr_t h,intptr_t a,int x,int y,int w,int hh,uint32 f)'),
    MonFrom=u.func('intptr_t __stdcall MonitorFromWindow(intptr_t h,uint32 f)'),MonInfo=u.func('int __stdcall GetMonitorInfoW(intptr_t m,void *p)'),
    Quns=sh.func('int __stdcall SHQueryUserNotificationState(void *p)');
  let R={x:0,y:0,w:Metrics(0),h:Metrics(1)};const keys=new Map(),btns=new Set();let seq=0;
  const mouse=(dx,dy,data,fl)=>{const b=Buffer.alloc(40);b.writeInt32LE(dx,8);b.writeInt32LE(dy,12);b.writeInt32LE(data,16);b.writeUInt32LE(fl,20);b.writeBigUInt64LE(BigInt(MAGIC),32);SendInput(1,b,40)};
  const key=(sc,ext,down)=>{const b=Buffer.alloc(40);b.writeUInt32LE(1,0);b.writeUInt16LE(sc&0xff,10);b.writeUInt32LE(8|(ext?1:0)|(down?0:2),12);b.writeBigUInt64LE(BigInt(MAGIC),24);SendInput(1,b,40)};
  const abs=(x,y)=>{x=Math.min(1,Math.max(0,x));y=Math.min(1,Math.max(0,y));const vx=Metrics(76),vy=Metrics(77),vw=Metrics(78),vh=Metrics(79);
    const px=R.x+Math.min(R.w-1,Math.floor(x*R.w)),py=R.y+Math.min(R.h-1,Math.floor(y*R.h));
    mouse(Math.ceil((px-vx)*65536/vw),Math.ceil((py-vy)*65536/vh),0,0x8000|0x4000|1)};
  const DN=[2,0x20,8,0x80,0x80],UP=[4,0x40,0x10,0x100,0x100];
  const btn=(b,d)=>{if(!(b in DN))return;mouse(0,0,b===3?1:b===4?2:0,d?DN[b]:UP[b]);d?btns.add(b):btns.delete(b)};
  const num=v=>Number.isFinite(v)?v:0;let tm=null,cur=null,excl=null,tried=new Map();
  function look(){
    const c=Buffer.alloc(24);c.writeUInt32LE(24,0);const vis=CursorInfo(c)?c.readUInt32LE(4)!==0:true;
    if(vis!==cur){cur=vis;port.postMessage({cursor:vis})}
    const q=Buffer.alloc(4);Quns(q);let ex=q.readInt32LE(0)===3;
    if(ex){ // echtes Vollbild-Spiel: randlos machen, sonst wird dort die Maus unsichtbar
      const h=Fg(),t=tried.get(String(h));
      if(!t){tried.set(String(h),Date.now());const n=Buffer.alloc(256),l=ClassName(h,n,120),cls=n.toString('utf16le',0,l*2);
        if(cls!=='UnrealWindow'&&Number(h)){const m=Buffer.alloc(40);m.writeUInt32LE(40,0);MonInfo(MonFrom(h,2),m);
          const x=m.readInt32LE(4),y=m.readInt32LE(8);SetL(h,-16,Number(BigInt(GetL(h,-16))&~0xC40000n));
          SetPos(h,0,x,y,m.readInt32LE(12)-x,m.readInt32LE(16)-y,0x34)}
        ex=false}
      else if(Date.now()-t<2000)ex=false}
    if(ex!==excl){excl=ex;port.postMessage({excl:ex})}}
  return{poll(on){clearInterval(tm);tm=null;cur=excl=null;if(on)tm=setInterval(look,200)},
    op(o){switch(o[0]){
      case'd':R={x:o[1],y:o[2],w:o[3],h:o[4]};break;
      case'n':seq=0;break;
      case'm':if(o[3]>seq){seq=o[3];abs(num(o[1]),num(o[2]))}break;
      case'r':mouse(num(o[1])|0,num(o[2])|0,0,1);break;
      case'b':if(o[3]!=null){if(o[5]>seq)seq=o[5];abs(num(o[3]),num(o[4]))}btn(o[1],o[2]);break;
      case'w':if(o[2])mouse(0,0,num(o[2])|0,0x800);if(o[1])mouse(0,0,num(o[1])|0,0x1000);break;
      case'k':{const id=o[1]+(o[2]?'e':'');key(num(o[1]),o[2],o[3]);o[3]?keys.set(id,o):keys.delete(id);break}
      case'x':for(const k of keys.values())key(k[1],k[2],0);keys.clear();for(const b of[...btns])btn(b,0);break}}}
}
