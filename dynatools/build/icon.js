const {chromium}=require('/home/claude/el/node_modules/playwright-core'),fs=require('fs');
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'}),p=await b.newPage();const svg=fs.readFileSync(__dirname+'/logo.svg','utf8');const out={};
for(const s of[16,24,32,48,64,128,256,512]){await p.setViewportSize({width:s,height:s});await p.setContent(`<style>*{margin:0}svg{display:block;width:${s}px;height:${s}px}</style>`+svg);out[s]=await p.screenshot({omitBackground:true})}
const d='/home/claude/dt/app/core/img/';fs.writeFileSync(d+'dyna.png',out[256]);fs.writeFileSync(d+'tray.png',out[16]);fs.writeFileSync(d+'tray@2x.png',out[32]);fs.writeFileSync(__dirname+'/dyna512.png',out[512]);
const L=[16,24,32,48,64,128,256],h=Buffer.alloc(6+16*L.length);h.writeUInt16LE(1,2);h.writeUInt16LE(L.length,4);let o=h.length;L.forEach((s,i)=>{const q=6+16*i;h[q]=s%256;h[q+1]=s%256;h.writeUInt16LE(1,q+4);h.writeUInt16LE(32,q+6);h.writeUInt32LE(out[s].length,q+8);h.writeUInt32LE(o,q+12);o+=out[s].length});
fs.writeFileSync(d+'dyna.ico',Buffer.concat([h,...L.map(s=>out[s])]));await b.close()})()
