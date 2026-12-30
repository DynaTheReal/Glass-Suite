const $=i=>document.getElementById(i),ui=(a,o)=>gl.send('ui',{a,...o});document.documentElement.dataset.t=new URLSearchParams(location.search).get('t');
const el=(t,p={},...k)=>{const e=document.createElement(t);for(const[a,v]of Object.entries(p))a==='class'?e.className=v:a.startsWith('on')||a==='value'||a==='disabled'?e[a]=v:e.setAttribute(a,v);e.append(...k);return e};
const btn=(t,f,c='')=>el('button',{class:'b '+c,onclick:f},t);
const svg=d=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.innerHTML=d;return s};
const row=(t,s,c)=>el('div',{class:'r'},el('div',{},t,...(s?[el('small',{},s)]:[])),c);
const sw=(on,f,l)=>el('button',{class:'sw',role:'switch','aria-checked':!!on,'aria-label':l,onclick:()=>f(!on)});
const pick=(v,opts,f,l)=>{const s=el('select',{'aria-label':l,onchange:e=>f(e.target.value)},...opts.map(([k,t])=>el('option',{value:k},t)));[...s.options].forEach(o=>o.selected=opts[o.index][0]===v);return s};
let S,view=null,sel=null,msg={t:'',c:''},step=0,sig='';const thumbs=new Map(),set=(k,v)=>ui('set',{k,v});
const status=f=>f.here?'Steuert gerade deinen PC':f.live?'Du bist verbunden':!f.on?'Offline':!f.ok?'Online, Zugriff ist ausgeschaltet':f.view?'Online, du darfst zuschauen':'Online';
function say(t,c=''){msg={t,c};const m=$('msg');if(m){m.textContent=t;m.className='msg '+c}}
async function join(e){e.preventDefault();const i=$('in'),g=$('go');g.disabled=true;say('Suche PC …');const r=await gl.call('join',i.value);g.disabled=false;if(r.err)say(r.err,'bad')}
const codeIn=()=>el('input',{class:'code',id:'in',placeholder:'ABC-DEF-GHJ',maxlength:14,spellcheck:'false',autocomplete:'off','aria-label':'Code vom Freund',oninput:e=>{const v=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,9);e.target.value=v.replace(/(...)(?=.)/g,'$1-')}});
const codeCards=()=>{const cp=btn('Code kopieren',()=>{ui('copy');cp.textContent='Kopiert';setTimeout(()=>cp.textContent='Code kopieren',1500)});
  return el('div',{class:'two'},el('div',{class:'card'},el('b',{},'Dein Code'),el('p',{},'Schick ihn deinem Freund. Er gilt einmal.'),el('div',{class:'code',id:'code',style:'display:grid;place-items:center'}),cp),
    el('form',{class:'card',onsubmit:join},el('b',{},'Code vom Freund'),el('p',{},'Gib seinen Code ein. Nur einer von euch muss das machen.'),codeIn(),el('button',{class:'b pri',id:'go'},'Hinzufügen')))};
const mon='<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M9 20h6M12 16v4"/>';
const kurz=f=>f.here?'Ist auf deinem PC':f.live?'Verbunden':f.open?'Verbindet …':!f.on?'Offline':!f.ok?'Zugriff aus':'Online';
const V={
 home:()=>[el('h1',{},'Meine Geräte'),el('p',{class:'sub'},S.friends.length?'Klick auf einen PC, um ihn zu steuern.':'Füge zuerst den PC von einem Freund hinzu.'),
  el('div',{class:'devs'},...S.friends.map(f=>{const m=el('button',{class:'ib mo','aria-label':'Einstellungen für '+f.name,title:'Name, Zugriff, Entfernen',onclick:()=>go('pc',f.id)},svg('<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="3"/>'));
    return el('div',{class:'dev'+(f.on?' on':'')+(f.open&&!f.live?' wait':'')},el('button',{class:'go',title:f.name+' steuern',onclick:()=>ui('connect',{id:f.id})},el('div',{class:'ring'},svg(mon)),el('b',{},f.name),el('small',{},kurz(f))),m)}),
   el('div',{class:'dev plus'},el('button',{class:'go',onclick:()=>go('add')},el('div',{class:'ring'},svg('<path d="M12 5v14M5 12h14"/>')),el('b',{},'PC hinzufügen')))),el('div',{class:'msg '+msg.c,id:'msg',role:'status'},msg.t)],
 add:()=>[el('h1',{},'PC hinzufügen'),el('p',{class:'sub'},'Danach könnt ihr euch gegenseitig steuern. Gib den Code nur echten Freunden.'),codeCards(),el('div',{id:'msg',class:'msg '+msg.c,role:'status'},msg.t)],
 pc:()=>{const f=S.friends.find(x=>x.id===sel);if(!f){view='home';return V.home()}const t=thumbs.get(f.id);
  const go=btn(f.open?'Fenster zeigen':f.view?'Zuschauen':'Steuern',()=>ui('connect',{id:f.id}),'pri');go.id='go2';
  const del=btn('Entfernen',()=>{if(del.dataset.s)ui('remove',{id:f.id});else{del.dataset.s=1;del.textContent='Wirklich entfernen?'}},'bad');
  return[el('button',{class:'nav back',onclick:()=>go('home')},svg('<path d="M14 6l-6 6 6 6"/>'),'Meine Geräte'),el('div',{class:'head'},el('div',{},el('h1',{},f.name),el('p',{class:'sub',id:'st'},status(f))),go),
   el('div',{class:'card shot'},t?el('img',{src:t,alt:'Letztes Bild von '+f.name}):el('div',{style:'text-align:center'},svg('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M9 20h6M12 16v4"/>'),'Nach dem ersten Verbinden siehst du hier das letzte Bild.')),
   el('div',{class:'card rows'},row('Zugriff auf meinen PC','Was '+f.name+' bei dir darf',pick(f.perm,[['control','Steuern'],['view','Nur zuschauen'],['off','Kein Zugriff']],v=>ui('perm',{id:f.id,v}),'Zugriff auf meinen PC')),
    row('Name','Nur bei dir sichtbar',el('input',{value:f.name,maxlength:40,'aria-label':'Name',onchange:e=>ui('nick',{id:f.id,v:e.target.value})})),row('PC entfernen','Dann braucht ihr einen neuen Code',del))]},
 log:()=>[el('div',{class:'head'},el('div',{},el('h1',{},'Verlauf'),el('p',{class:'sub'},'Wer wann mit wem verbunden war')),...(S.log.length?[btn('Leeren',()=>ui('clearlog'))]:[])),
  S.log.length?el('div',{class:'card rows'},...S.log.map(l=>row(l.dir==='in'?l.name+' war auf deinem PC':'Du warst auf '+l.name,new Date(l.at).toLocaleString('de-DE',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}),el('span',{style:'color:var(--dim)'},l.min?l.min+' Min.':'unter 1 Min.')))):el('p',{class:'sub',style:'margin-top:26px'},'Noch keine Verbindungen.')],
 set:()=>[el('h1',{},'Einstellungen'),el('div',{class:'card rows'},row('Name von meinem PC','So sehen dich deine Freunde',el('input',{id:'name',value:S.name,maxlength:40,'aria-label':'Name von meinem PC',onchange:e=>set('name',e.target.value)})),
   row('Mein PC ist erreichbar','Aus: niemand kann sich verbinden',sw(S.reachable,v=>set('reachable',v),'Mein PC ist erreichbar')),...(S.hub?[]:[row('Mit Windows starten','Läuft leise im Hintergrund',sw(S.autostart,v=>set('autostart',v),'Mit Windows starten'))])),
  el('div',{class:'card rows'},row('Kopieren und Einfügen teilen','Text kopieren, beim anderen PC einfügen',sw(S.clip,v=>set('clip',v),'Kopieren und Einfügen teilen')),row('Vollbild verlassen','Tasten zum Zurückkommen',pick(S.exit,[['X','Strg + Shift + X'],['F10','Strg + Shift + F10'],['Ende','Strg + Shift + Ende']],v=>set('exit',v),'Vollbild verlassen')),
   row('Empfangene Dateien','Liegen in Downloads, Ordner GlassLink',btn('Ordner öffnen',()=>ui('folder')))),
  el('div',{class:'card rows'},row('Etwas klappt nicht?','Bericht kopieren und schicken',(()=>{const b=btn('Bericht kopieren',()=>{ui('report');b.textContent='Kopiert';setTimeout(()=>b.textContent='Bericht kopieren',1500)});return b})()),...(S.hub?[]:[row('Dunkelmodus','',sw(S.theme==='dark',v=>set('theme',v?'dark':'light'),'Dunkelmodus'))]),row('Version','',el('span',{style:'color:var(--dim)'},S.version)))]};
const go=(v,id)=>{view=v;sel=id||null;if(v==='add')msg={t:'',c:''};sig='';draw(S);$('view').scrollTop=0};
function setup(){const n=(t,f,back)=>el('div',{class:'go'},back?btn('Zurück',()=>{step--;setup()}):el('span',{},'Schritt '+(step+1)+' von 3'),btn(t,f,'pri'));
  const k=[()=>{const i=el('input',{class:'t',id:'sname',value:S.name,maxlength:40,'aria-label':'Name'});return[el('img',{src:'icon.png',alt:''}),el('h1',{},'Wie heißt dein PC?'),el('p',{class:'sub'},'So sehen dich deine Freunde in GlassLink.'),i,n('Weiter',()=>{set('name',i.value);S.name=i.value||S.name;step=1;setup()})]},
   ()=>[el('h1',{},'Wie soll GlassLink laufen?'),el('p',{class:'sub'},'Du kannst alles später ändern.'),el('div',{class:'card rows'},row('Mein PC ist erreichbar','Freunde mit Code kommen ohne Nachfrage drauf',sw(S.reachable,v=>{set('reachable',v);S.reachable=v;setup()},'Mein PC ist erreichbar')),...(S.hub?[]:[row('Mit Windows starten','Damit ihr euch immer erreicht',sw(S.autostart,v=>{set('autostart',v);S.autostart=v;setup()},'Mit Windows starten'))]),row('Kopieren und Einfügen teilen','Nur solange ihr verbunden seid',sw(S.clip,v=>{set('clip',v);S.clip=v;setup()},'Kopieren und Einfügen teilen'))),n('Weiter',()=>{step=2;setup()},1)],
   ()=>[el('h1',{},'Alles bereit'),el('p',{class:'sub'},'Tausch jetzt mit einem Freund einen Code aus. Er braucht dafür auch GlassLink.'),el('div',{class:'card rows'},row('Sicherheit','Oben am Bildschirm steht immer, wer verbunden ist. Dort kannst du sofort trennen.',el('span'))),n('Loslegen',()=>{set('setup');$('setup').classList.add('hide');go(S.friends.length?'home':'add')},1)]][step]();$('sb').replaceChildren(...k)}
function draw(s){const first=!S;S=s;document.documentElement.dataset.t=s.theme;
  if(first){if(!s.setup){$('setup').classList.remove('hide');setup()}view='home'}
  document.querySelectorAll('.nav[data-v]').forEach(b=>b.classList.toggle('sel',b.dataset.v===(view==='pc'?'home':view)));
  $('net').replaceChildren(el('i',{class:'dot'+(s.online&&s.reachable?' on':'')}),!s.online?'Verbinde mit dem Internet …':s.reachable?'Dein PC ist erreichbar':'Dein PC ist nicht erreichbar');
  // nur neu zeichnen, wenn sich etwas geändert hat (sonst verliert man beim Tippen den Fokus)
  const k=JSON.stringify([view,sel,s.theme,view==='pc'?[s.friends.find(f=>f.id===sel),thumbs.get(sel)?.length]:view==='log'?s.log:view==='home'?[s.friends,msg]:view==='set'?{...s,friends:0,code:0,online:0,log:0}:0]);
  if(k!==sig){const a=document.activeElement;if(!(sig&&a?.tagName==='INPUT'&&$('w').contains(a)&&view!=='add')){sig=k;$('w').replaceChildren(...V[view]())}else if($('st')){const f=s.friends.find(x=>x.id===sel);if(f)$('st').textContent=status(f)}}
  if($('code'))$('code').textContent=s.online?s.code:'…'}
document.querySelectorAll('.nav[data-v]').forEach(b=>b.onclick=()=>go(b.dataset.v));
gl.on('state',draw);gl.on('paired',id=>{if(S){const f=S.friends.find(x=>x.id===id);go('home');say((f?f.name:'PC')+' ist hinzugefügt. Ihr könnt euch jetzt gegenseitig steuern.','ok')}});gl.on('thumb',t=>{thumbs.set(t.id,t.src);if(S)draw(S)});
gl.call('thumbs').then(l=>l.forEach(([k,v])=>thumbs.set(k,v))).finally(()=>gl.call('state').then(draw));
