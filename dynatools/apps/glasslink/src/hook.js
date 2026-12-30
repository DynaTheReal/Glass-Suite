// Läuft NUR im Vollbild: fängt alle Tasten (auch Windows-Taste, Alt+Tab) ab und schickt sie zum anderen PC.
const port=process.parentPort;
const {koffi,u,Proc,MAGIC}=require('./win');
const SetHook=u.func('intptr_t __stdcall SetWindowsHookExW(int id, HookProc *f, intptr_t mod, uint32 tid)'),Unhook=u.func('int __stdcall UnhookWindowsHookEx(intptr_t h)'),
  Next=u.func('intptr_t __stdcall CallNextHookEx(intptr_t h,int n,uintptr_t w,KBDLLHOOKSTRUCT *l)'),
  Wait=u.func('uint32 __stdcall MsgWaitForMultipleObjects(uint32 n,void *h,int all,uint32 ms,uint32 mask)'),
  Peek=u.func('int __stdcall PeekMessageW(void *m,intptr_t h,uint32 a,uint32 b,uint32 r)'),
  Mod=koffi.load('kernel32.dll').func('intptr_t __stdcall GetModuleHandleW(void *n)');
let h=0,exitVk=0x58,ctrl=new Set(),shift=new Set(),out=[];const msg=Buffer.alloc(64);
const cb=koffi.register((n,w,l)=>{
  if(n!==0)return Next(h,n,w,l);
  const k=koffi.decode(l,'KBDLLHOOKSTRUCT');
  if(Number(k.extra)===MAGIC)return Next(h,n,w,l);           // kommt vom Freund, nicht zurückschicken
  const down=!(k.flags&0x80);
  if(k.vk===0xA2||k.vk===0xA3||k.vk===0x11)down?ctrl.add(k.vk):ctrl.delete(k.vk);
  if(k.vk===0xA0||k.vk===0xA1||k.vk===0x10)down?shift.add(k.vk):shift.delete(k.vk);
  if(down&&k.vk===exitVk&&ctrl.size&&shift.size){out.push('exit');return 1}
  if(k.sc!==0x21d)out.push([k.sc&0xff,(k.flags&1)?1:0,down?1:0]); // 0x21d = unechtes Strg bei AltGr
  return 1},koffi.pointer(Proc));
function off(){if(h){Unhook(h);h=0}ctrl.clear();shift.clear()}
function flush(){for(const o of out){if(o==='exit'){off();port.postMessage({exit:1})}else port.postMessage({k:o})}out=[]}
function loop(){if(!h)return;Wait(0,null,0,8,0x4ff);while(Peek(msg,0,0,0,1));flush();setImmediate(loop)}
port.on('message',e=>{const d=e.data;if(d.exit)exitVk=d.exit;if(d.on===true&&!h){h=Number(SetHook(13,cb,Mod(null),0));port.postMessage({hooked:!!h});loop()}if(d.on===false)off()});
