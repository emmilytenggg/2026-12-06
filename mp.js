// =====================================================================
// mp.js：連到老師「全班共用伺服器」的小工具（全班都用同一份，不要修改）
//
// 用法（寫在 sketch.js）：
//   MP.connect(SERVER_URL, { name: '暱稱', look: 0, room: '' });
//   MP.on('status',  s    => { ... });   // 'connecting' | 'online' | 'offline' | 'error'，第二個參數是說明文字
//   MP.on('welcome', info => { ... });   // 加入成功：{ id, name, room }
//   MP.on('players', list => { ... });   // 同房間所有人：[{ id, name, look, x, z, r, n, done, me }]
//   MP.on('chat',    msg  => { ... });   // 聊天：{ name, text, sys }（sys = 系統訊息）
//   MP.on('rank',    data => { ... });   // 排行榜
//   MP.move(x, z, r);                    // 回報自己的位置與面向（可以每一格都呼叫，會自動節流）
//   MP.progress(n, firstTry);            // 回報答對幾題（0～6）
//   MP.chat('文字');                      // 送出聊天
//   MP.rename('新暱稱');                  // 換暱稱（會重新加入）
//   MP.send('種類', 資料);  MP.onMessage('種類', (資料, 送的人) => { ... });   // 自訂多人訊息
//
// 房間：room 留空 = 自動用 GitHub 帳號（https://帳號.github.io）當房間；填相同名稱的人會在同一個房間
// =====================================================================
(function () {
  const handlers = {}, custom = {};
  const emit = (ev, ...a) => (handlers[ev] || []).forEach(fn => { try { fn(...a); } catch (e) { console.error(e); } });
  const MP = {
    socket: null, me: null, room: null, joined: false,
    players: new Map(),                              // id → { id, name, look, x, z, r, n, done, me }
    _pid: new Map(), _opt: {}, _url: '', _last: 0, _lastPos: '',
    on(ev, fn) { (handlers[ev] = handlers[ev] || []).push(fn); return MP; },
    onMessage(type, fn) { (custom[type] = custom[type] || []).push(fn); return MP; },

    connect(url, opt = {}) {
      MP._url = (url || '').replace(/\/+$/, ''); MP._opt = { name: opt.name || '玩家', look: opt.look || 0, room: opt.room || '' };
      emit('status', 'connecting', '連線中…');
      if (typeof io === 'undefined') {               // 網頁沒載 socket.io：從老師的伺服器載
        const sc = document.createElement('script');
        sc.src = (MP._url || '') + '/socket.io/socket.io.min.js';
        sc.onload = () => MP._open();
        sc.onerror = () => emit('status', 'error', '連不上伺服器（載不到 socket.io）');
        document.head.appendChild(sc);
      } else MP._open();
      return MP;
    },
    _open() {
      if (MP.socket) MP.socket.disconnect();
      const s = MP.socket = MP._url ? io(MP._url) : io();
      s.on('connect', () => { MP.joined = false; s.emit('join', MP._opt); });
      s.on('connect_error', e => emit('status', 'error', '連線失敗：' + (e && e.message || '')));
      s.on('disconnect', () => { MP.joined = false; MP.players.clear(); MP._pid.clear(); emit('players', []); emit('status', 'offline', '已離線'); });
      s.on('notice', t => emit('status', 'error', t));
      s.on('welcome', w => {
        MP.me = w.id; MP.room = w.room; MP.joined = true; MP._opt.name = w.name;
        emit('status', 'online', `已連上（房間：${w.room}）`);
        emit('welcome', { id: w.id, name: w.name, room: w.room, x: w.x, z: w.z });
        (w.history || []).forEach(m => emit('chat', m));
      });
      s.on('roster', list => {                       // [pid, id, name, look]
        const old = MP.players; MP.players = new Map(); MP._pid.clear();
        list.forEach(([pid, id, name, look]) => {
          const o = old.get(id) || { x: 0, z: 0, r: 0, n: 0, done: false };
          const p = { ...o, id, name, look, me: id === MP.me };
          MP.players.set(id, p); MP._pid.set(pid, p);
        });
        emit('players', [...MP.players.values()]);
      });
      s.on('p', list => {                            // [pid, x, z, r, n, done]
        list.forEach(([pid, x, z, r, n, d]) => { const p = MP._pid.get(pid); if (p) Object.assign(p, { x, z, r, n, done: !!d }); });
        emit('players', [...MP.players.values()]);
      });
      s.on('chat', m => emit('chat', m));
      s.on('rank', r => emit('rank', r));
      s.on('custom', m => (custom[m.type] || []).forEach(fn => { try { fn(m.data, m.from); } catch (e) { console.error(e); } }));
    },
    move(x, z, r = 0) {
      if (!MP.joined) return;
      const now = Date.now(), key = `${x.toFixed(2)},${z.toFixed(2)},${r.toFixed(2)}`;
      if (now - MP._last < 100 || key === MP._lastPos) return;   // 每秒最多 10 次，沒動就不送
      MP._last = now; MP._lastPos = key; MP.socket.emit('move', { x, z, r });
    },
    progress(n, firstTry = 0) { if (MP.joined) MP.socket.emit('progress', { n, firstTry }); },
    chat(text) { if (MP.joined && text) MP.socket.emit('chat', String(text)); },
    rename(name) { MP._opt.name = name; if (MP.socket) { MP.socket.disconnect(); MP._open(); } },
    send(type, data) { if (MP.joined) MP.socket.emit('custom', { type, data }); },
  };
  window.MP = MP;
})();
