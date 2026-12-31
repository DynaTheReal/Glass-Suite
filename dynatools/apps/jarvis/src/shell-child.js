// Fragt Windows direkt (COM), ohne PowerShell: welche Dateien sind im Explorer markiert, welche Apps gibt es im Startmenü.
// Eigener Prozess: Hängt der Explorer kurz, merkt Jarvis davon nichts.
const fs = require('fs'), koffi = require('koffi'), out = o => { try { fs.writeSync(1, JSON.stringify(o) + '\n'); } catch { process.exit(0); } };
const u = koffi.load('user32.dll'), ole = koffi.load('ole32.dll'), sh = koffi.load('shell32.dll');
const guid = s => { const p = s.split('-'), b = Buffer.alloc(16); b.writeUInt32LE(parseInt(p[0], 16), 0); b.writeUInt16LE(parseInt(p[1], 16), 4); b.writeUInt16LE(parseInt(p[2], 16), 6); Buffer.from(p[3] + p[4], 'hex').copy(b, 8); return b; };
const CoInit = ole.func('int32 __stdcall CoInitializeEx(void *p, uint32 f)'), CoCreate = ole.func('int32 __stdcall CoCreateInstance(void *c, void *o, uint32 x, void *i, _Out_ void **pp)'), CoFree = ole.func('void __stdcall CoTaskMemFree(void *p)'), Parse = sh.func('int32 __stdcall SHCreateItemFromParsingName(str16 n, void *b, void *i, _Out_ void **pp)');
const FindEx = u.func('intptr_t __stdcall FindWindowExW(intptr_t p, intptr_t a, str16 c, void *t)'), Ancestor = u.func('intptr_t __stdcall GetAncestor(intptr_t h, uint32 f)');
const pr = (n, a) => koffi.proto(`int32 __stdcall sc_${n}(void *self${a ? ', ' + a : ''})`), P = { rel: pr('rel', ''), qi: pr('qi', 'void *i, _Out_ void **o'), item: pr('item', 'void *v, _Out_ void **o'), zahl: pr('zahl', '_Out_ int32 *n'), qs: pr('qs', 'void *s, void *i, _Out_ void **o'), raus: pr('raus', '_Out_ void **o'), hwnd: pr('hwnd', '_Out_ intptr_t *h'), items: pr('items', 'uint32 f, void *i, _Out_ void **o'), at: pr('at', 'uint32 n, _Out_ void **o'), name: pr('name', 'uint32 f, _Out_ void **s'), desk: pr('desk', 'void *a, void *b, int32 c, _Out_ int32 *h, int32 o, _Out_ void **d'), bind: pr('bind', 'void *b, void *h, void *i, _Out_ void **o'), next: pr('next', 'uint32 n, _Out_ void **o, _Out_ uint32 *g') };
const call = (o, i, p, ...a) => koffi.call(koffi.decode(koffi.decode(o, 'void *'), i * 8, 'void *'), p, o, ...a), rel = o => { try { if (o) call(o, 2, P.rel); } catch {} };
const hol = (o, i, p, ...a) => { const r = [null]; return call(o, i, p, ...a, r) >= 0 ? r[0] : null; };
const I = { fenster: guid('9BA05972-F6A8-11CF-A442-00A0C90A8F39'), iFenster: guid('85CB6900-4D95-11CF-960C-0080C7F4EE85'), dienst: guid('6D5140C1-7436-11CE-8034-00AA006009FA'), oben: guid('4C96BE40-915C-11CF-99D3-00AA004AE837'), browser: guid('000214E2-0000-0000-C000-000000000046'), ansicht: guid('CDE725B0-CCC9-4519-917E-325D72FAB4CE'), liste: guid('B63EA76D-1F85-456F-A19C-48159EFA858B'), item: guid('43826D1E-E718-42EE-BC55-A1E261C37BFE'), aufz: guid('94F60519-2850-4924-AA5A-D15E84868039'), iAufz: guid('70629033-E363-4A28-A567-0DB78006E6D7') };
const name = (it, f) => { const s = hol(it, 5, P.name, f); if (!s) return ''; try { return koffi.decode(s, 'char16_t', -1); } finally { CoFree(s); } };
const zahl = n => { const b = Buffer.alloc(24); b.writeUInt16LE(3, 0); b.writeInt32LE(n, 8); return b; };
CoInit(null, 2);
function ausFenster(disp, passt) {   // die Auswahl in einem Explorer-Fenster, null = nicht das richtige Fenster
  let d, b, v, f, l; try {
    d = hol(disp, 0, P.qi, I.dienst); b = d && hol(d, 3, P.qs, I.oben, I.browser); if (!b) return null; const h = [0]; call(b, 3, P.hwnd, h); if (!passt(h[0])) return null;
    v = hol(b, 15, P.raus); f = v && hol(v, 0, P.qi, I.ansicht); l = f && hol(f, 8, P.items, 1, I.liste); if (!l) return []; const n = [0], o = []; call(l, 7, P.zahl, n);
    for (let i = 0; i < Math.min(n[0], 200); i++) { const it = hol(l, 8, P.at, i); if (it) { const p = name(it, 0x80058000); if (p) o.push(p); rel(it); } } return o;
  } finally { for (const x of [l, f, v, b, d]) rel(x); }
}
function auswahl(hwnd, desktop) {
  const pp = [null]; if (CoCreate(I.fenster, null, 4, I.iFenster, pp) < 0 || !pp[0]) throw Error('Explorer antwortet nicht'); const w = pp[0]; try {
    if (desktop) { const h = [0], d = [null]; if (call(w, 15, P.desk, zahl(0), Buffer.alloc(24), 8, h, 1, d) < 0 || !d[0]) throw Error('Desktop antwortet nicht'); try { return ausFenster(d[0], () => true) || []; } finally { rel(d[0]); } }
    const n = [0]; call(w, 7, P.zahl, n); const tab = Number(FindEx(hwnd, 0, 'ShellTabWindowClass', null));
    for (let i = 0; i < n[0]; i++) { const d = hol(w, 8, P.item, zahl(i)); if (!d) continue; try { const r = ausFenster(d, h => tab ? Number(h) === tab : Number(Ancestor(h, 2)) === Number(hwnd) || Number(h) === Number(hwnd)); if (r) return r; } catch {} finally { rel(d); } } return [];
  } finally { rel(w); }
}
function apps() {
  const pp = [null]; if (Parse('shell:AppsFolder', null, I.item, pp) < 0 || !pp[0]) throw Error('AppsFolder geht nicht'); const e = hol(pp[0], 3, P.bind, null, I.aufz, I.iAufz), o = []; rel(pp[0]); if (!e) throw Error('Liste geht nicht');
  for (let i = 0; i < 3000; i++) { const it = [null], g = [0]; if (call(e, 3, P.next, 1, it, g) !== 0 || !it[0]) break; const n = name(it[0], 0), id = name(it[0], 0x80018001); rel(it[0]); if (n && id) o.push({ Name: n, AppID: id }); } rel(e); return o;
}
let buf = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', d => { buf += d; const l = buf.split('\n'); buf = l.pop(); for (const x of l) if (x) { const j = JSON.parse(x); let r, err; try { r = j.a === 'apps' ? apps() : auswahl(j.h, j.desktop); } catch (e) { err = e.message; } out({ id: j.id, r, err }); } }); process.stdin.on('end', () => process.exit(0)); out({ bereit: 1 });
