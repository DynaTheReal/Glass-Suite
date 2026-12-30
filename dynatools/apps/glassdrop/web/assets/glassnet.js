// GlassNet – Geräte finden (MQTT) + Dateien direkt übertragen (WebRTC)
// Läuft im Browser (Handy-Website) und in der PC-App (Electron-Renderer).
(function (root) {
  const NS = 'glassdrop/v2';
  const BROKERS = (root.GD_BROKERS) || ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
  const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  const CHUNK = 64 * 1024;

  // kleiner Hash (kein crypto.subtle nötig)
  function hash(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }
  const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');

  function onceJSON(ch, ms) {
    return new Promise((res, rej) => {
      const t = setTimeout(() => { ch.removeEventListener('message', f); rej(new Error('timeout')); }, ms);
      const f = e => { if (typeof e.data !== 'string') return; clearTimeout(t); ch.removeEventListener('message', f); res(JSON.parse(e.data)); };
      ch.addEventListener('message', f);
      ch.addEventListener('close', () => { clearTimeout(t); rej(new Error('Verbindung getrennt')); }, { once: true });
    });
  }
  function waitOpen(ch, ms) {
    return new Promise((res, rej) => {
      if (ch.readyState === 'open') return res();
      const t = setTimeout(() => rej(new Error('Keine direkte Verbindung möglich')), ms);
      ch.onopen = () => { clearTimeout(t); res(); };
    });
  }

  class GlassNet {
    // opts: { id, name, type:'pc'|'phone', code, mqtt, onPeers(list), onStatus(s), onRequest(req)->Promise<bool>, createSink(req)->sink, onRecvProgress(p,req) }
    constructor(opts) {
      this.o = opts; this.peers = new Map(); this.sessions = new Map(); this.rooms = []; this.client = null; this.status = 'start';
      this.ip = '';
      setInterval(() => this._expire(), 3000);
    }
    _setStatus(s) { this.status = s; this.o.onStatus && this.o.onStatus(s); }
    async start() {
      this._setStatus('verbinde');
      try {
        const c = new AbortController(); setTimeout(() => c.abort(), 5000);
        this.ip = (await (await fetch('https://api.ipify.org?format=json', { signal: c.signal, cache: 'no-store' })).json()).ip || '';
      } catch { this.ip = ''; }
      this._makeRooms();
      this._connect(0);
      addEventListener('beforeunload', () => this._announce('bye'));
      setInterval(() => this._announce('ping'), 5000);
    }
    _makeRooms() {
      this.rooms = [];
      if (this.ip) this.rooms.push({ id: 'n' + hash('ip:' + this.ip), kind: 'nah' });
      if (this.o.public) this.rooms.push({ id: 'p' + hash('glassdrop-public-lobby'), kind: 'public' });
      const lob = [...new Set([].concat(this.o.lobbies || [], this.o.code ? [this.o.code] : []).map(l => String(l).toUpperCase().trim()).filter(Boolean))];
      lob.forEach(l => this.rooms.push({ id: 'c' + hash('code:' + l), kind: 'lobby:' + l }));
    }
    // Lobbys ändern: öffentlich an/aus, eigene Lobbys (Name/Code)
    setLobbies(pub, lobbies) {
      const old = this.rooms.slice();
      this.o.public = !!pub; this.o.lobbies = lobbies || []; this.o.code = '';
      this._makeRooms();
      if (this.client && this.client.connected) {
        old.forEach(r => { if (!this.rooms.some(n => n.id === r.id)) { this.client.publish(`${NS}/${r.id}/p`, JSON.stringify({ k: 'leave', id: this.o.id })); this.client.unsubscribe(`${NS}/${r.id}/p`); } });
        this._subscribe(); this._announce('hello');
      }
      for (const p of this.peers.values()) for (const k of [...p.kinds.keys()]) if (!this.rooms.some(r => r.kind === k)) p.kinds.delete(k);
      this._expire(true);
    }
    setCode(code) { this.setLobbies(this.o.public, code ? [code] : []); }
    lobbyKinds() { return this.rooms.map(r => r.kind); }
    _connect(i) {
      const url = BROKERS[i % BROKERS.length];
      const c = this.o.mqtt.connect(url, { clientId: 'gd' + this.o.id.slice(0, 10) + Math.random().toString(16).slice(2, 6), clean: true, keepalive: 30, reconnectPeriod: 2500, connectTimeout: 8000, timerVariant: 'native' });
      let ok = false;
      const fail = setTimeout(() => { if (!ok) { try { c.end(true); } catch {} this._connect(i + 1); } }, 9000);
      c.on('connect', () => { ok = true; clearTimeout(fail); this.client = c; this._subscribe(); this._announce('hello'); this._setStatus('online'); });
      c.on('reconnect', () => this._setStatus('verbinde'));
      c.on('offline', () => this._setStatus('offline'));
      c.on('message', (t, p) => this._msg(t, p));
    }
    _subscribe() {
      const topics = this.rooms.map(r => `${NS}/${r.id}/p`).concat(`${NS}/d/${this.o.id}`);
      this.client.subscribe(topics, { qos: 0 });
    }
    _announce(k) {
      if (!this.client || !this.client.connected) return;
      const body = JSON.stringify({ k, id: this.o.id, name: this.o.name, type: this.o.type, t: Date.now() });
      this.rooms.forEach(r => this.client.publish(`${NS}/${r.id}/p`, body));
    }
    _emit() { this.o.onPeers && this.o.onPeers(this.list()); }
    list() { return [...this.peers.values()].filter(p => p.kinds.size).map(p => ({ id: p.id, name: p.name, type: p.type, kinds: [...p.kinds.keys()] })).sort((a, b) => a.name.localeCompare(b.name)); }
    _expire(force) {
      let ch = !!force; const now = Date.now();
      for (const [id, p] of this.peers) {
        for (const [k, t] of p.kinds) if (now - t > 16000) { p.kinds.delete(k); ch = true; }
        if (!p.kinds.size) { this.peers.delete(id); ch = true; }
      }
      if (ch) this._emit();
    }
    _msg(topic, payload) {
      let m; try { m = JSON.parse(payload.toString()); } catch { return; }
      if (topic.endsWith('/p')) {
        if (!m.id || m.id === this.o.id) return;
        const room = this.rooms.find(r => topic === `${NS}/${r.id}/p`);
        if (!room) return;
        if (m.k === 'bye') { if (this.peers.delete(m.id)) this._emit(); return; }
        const p0 = this.peers.get(m.id);
        if (m.k === 'leave') { if (p0) { p0.kinds.delete(room.kind); this._expire(true); } return; }
        const p = p0 || { id: m.id, kinds: new Map() };
        const changed = !p0 || p.name !== m.name || !p.kinds.has(room.kind);
        const tp = ['pc', 'tablet', 'phone'].includes(m.type) ? m.type : 'phone';
        Object.assign(p, { name: String(m.name || 'Gerät').slice(0, 40), type: tp, seen: Date.now() });
        p.kinds.set(room.kind, Date.now());
        this.peers.set(m.id, p);
        if (m.k === 'hello') this._announce('ping');
        if (changed) this._emit();
        return;
      }
      if (m.to !== this.o.id) return;
      this._signal(m);
    }
    _sig(to, sid, type, data) { this.client && this.client.publish(`${NS}/d/${to}`, JSON.stringify({ to, from: this.o.id, sid, type, data })); }
    async _flush(s) { for (const c of s.q.splice(0)) { try { await s.pc.addIceCandidate(c); } catch {} } }
    async _signal(m) {
      let s = this.sessions.get(m.sid);
      if (m.type === 'offer') {
        const pc = new RTCPeerConnection({ iceServers: ICE });
        s = { pc, q: [], from: m.from }; this.sessions.set(m.sid, s);
        pc.onicecandidate = e => { if (e.candidate) this._sig(m.from, m.sid, 'ice', e.candidate.toJSON()); };
        pc.ondatachannel = e => this._recv(e.channel, m.from, m.sid);
        pc.onconnectionstatechange = () => { if (['closed', 'failed'].includes(pc.connectionState)) this.sessions.delete(m.sid); };
        await pc.setRemoteDescription(m.data);
        const a = await pc.createAnswer(); await pc.setLocalDescription(a);
        this._sig(m.from, m.sid, 'answer', { type: pc.localDescription.type, sdp: pc.localDescription.sdp });
        this._flush(s);
      } else if (!s) return;
      else if (m.type === 'answer') { await s.pc.setRemoteDescription(m.data); this._flush(s); }
      else if (m.type === 'ice') { if (s.pc.remoteDescription) { try { await s.pc.addIceCandidate(m.data); } catch {} } else s.q.push(m.data); }
    }

    // items: [{ name, size, type, read(start,end) -> Promise<ArrayBuffer> }]
    async send(to, items, meta = {}, onProg) {
      const sid = rid();
      const pc = new RTCPeerConnection({ iceServers: ICE });
      const s = { pc, q: [] }; this.sessions.set(sid, s);
      const ch = pc.createDataChannel('gd', { ordered: true }); ch.binaryType = 'arraybuffer';
      pc.onicecandidate = e => { if (e.candidate) this._sig(to, sid, 'ice', e.candidate.toJSON()); };
      try {
        await pc.setLocalDescription(await pc.createOffer());
        this._sig(to, sid, 'offer', { type: pc.localDescription.type, sdp: pc.localDescription.sdp });
        onProg && onProg({ phase: 'verbinde', p: 0 });
        await waitOpen(ch, 25000);
        const total = items.reduce((a, f) => a + f.size, 0);
        ch.send(JSON.stringify({ k: 'req', from: this.o.name, fromId: this.o.id, fromType: this.o.type, files: items.map(f => ({ name: f.name, size: f.size, type: f.type || '' })), total, meta }));
        onProg && onProg({ phase: 'warte', p: 0 });
        const ans = await onceJSON(ch, 120000);
        if (!ans.ok) throw new Error('Abgelehnt');
        let sent = 0;
        ch.bufferedAmountLowThreshold = 1 << 20;
        for (let i = 0; i < items.length; i++) {
          const f = items[i];
          ch.send(JSON.stringify({ k: 'fs', i }));
          for (let off = 0; off < f.size; off += CHUNK) {
            const buf = await f.read(off, Math.min(off + CHUNK, f.size));
            if (ch.bufferedAmount > 8 << 20) await new Promise(r => { ch.onbufferedamountlow = () => { ch.onbufferedamountlow = null; r(); }; });
            if (ch.readyState !== 'open') throw new Error('Verbindung getrennt');
            ch.send(buf); sent += buf.byteLength;
            onProg && onProg({ phase: 'sende', p: total ? sent / total : 1 });
          }
          ch.send(JSON.stringify({ k: 'fe', i }));
        }
        ch.send(JSON.stringify({ k: 'done' }));
        onProg && onProg({ phase: 'fertig-warte', p: 1 });
        const fin = await onceJSON(ch, 30 * 60000);
        return fin;
      } finally {
        setTimeout(() => { try { pc.close(); } catch {} this.sessions.delete(sid); }, 1500);
      }
    }

    _recv(ch, from, sid) {
      ch.binaryType = 'arraybuffer';
      let req = null, sink = null, got = 0, queue = Promise.resolve(), dead = false;
      const handle = async (data) => {
        if (dead) return;
        if (typeof data === 'string') {
          const m = JSON.parse(data);
          if (m.k === 'req') {
            req = { ...m, sid, peer: from };
            const ok = await this.o.onRequest(req).catch(() => false);
            ch.send(JSON.stringify({ k: 'ans', ok }));
            if (!ok) { dead = true; return; }
            sink = await this.o.createSink(req);
          } else if (m.k === 'fs') await sink.start(m.i, req.files[m.i]);
          else if (m.k === 'fe') await sink.end(m.i);
          else if (m.k === 'done') { const r = await sink.finish(); ch.send(JSON.stringify({ k: 'fin', ok: true, ...(r || {}) })); }
        } else if (sink) {
          await sink.chunk(data); got += data.byteLength;
          this.o.onRecvProgress && this.o.onRecvProgress(req.total ? got / req.total : 1, req);
        }
      };
      ch.onmessage = e => { const d = e.data; queue = queue.then(() => handle(d)).catch(err => { console.error(err); dead = true; sink && sink.abort && sink.abort(); }); };
      ch.onclose = () => { if (sink && !sink.done && sink.abort) sink.abort(); };
    }
  }
  GlassNet.hash = hash; GlassNet.rid = rid;
  root.GlassNet = GlassNet;
})(typeof window !== 'undefined' ? window : globalThis);
