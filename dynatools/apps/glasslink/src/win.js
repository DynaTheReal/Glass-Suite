const koffi=require('koffi');const u=koffi.load('user32.dll');
const K=koffi.struct('KBDLLHOOKSTRUCT',{vk:'uint32',sc:'uint32',flags:'uint32',time:'uint32',extra:'uintptr_t'});
const Proc=koffi.proto('intptr_t __stdcall HookProc(int n, uintptr_t w, KBDLLHOOKSTRUCT *l)');
module.exports={koffi,u,K,Proc,MAGIC:0x474c4e4b,
  SendInput:u.func('uint32 __stdcall SendInput(uint32 n, void *p, int cb)')};
