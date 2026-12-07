(() => {
'use strict';
const CFG = window.TUSK || {};
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = s => { s = Math.floor(s || 0); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const fmtDur = s => s > 0 ? fmt(s) : '–:––';
const fmtN = n => String(Math.round(+n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const plural = (n, a, b, c) => { const m = n % 100; if (m >= 11 && m <= 14) return c; const k = n % 10; return k === 1 ? a : (k >= 2 && k <= 4) ? b : c; };
const icon = (n, c = 'i') => `<svg class="${c}"><use href="#${n}"/></svg>`;
const grad = seed => { let h = 0; for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; const a = h % 360, b = (a + 40 + (h >> 8) % 90) % 360; return `linear-gradient(135deg,hsl(${a} 75% 52%),hsl(${b} 80% 58%))`; };

if (!CFG.SUPABASE_URL || !CFG.SUPABASE_ANON_KEY || !window.supabase) {
  el('content').innerHTML = `<div class="formbox"><h1>Осталось подключить базу</h1><p class="muted">Откройте <b>config.js</b> и впишите <b>SUPABASE_URL</b> и <b>SUPABASE_ANON_KEY</b> из вашего проекта Supabase. Подробная инструкция — в README.md.</p></div>`;
  return;
}
const SB_URL = CFG.SUPABASE_URL.replace(/\/$/, '');
const sb = window.supabase.createClient(SB_URL, CFG.SUPABASE_ANON_KEY);
const encSeg = x => encodeURIComponent(x).replace(/['()]/g, c => '%' + c.charCodeAt(0).toString(16));
const pub = (bucket, path) => path ? `${SB_URL}/storage/v1/object/public/${bucket}/${String(path).split('/').map(encSeg).join('/')}` : '';

let ME = null, LIKED = new Set(), FOLLOWS = new Set();
let pending = [];
const flash = (m, t = 'ok') => pending.push([m, t]);
const say = (m, t = 'err') => { el('flash').innerHTML = `<div class="alert ${t}">${esc(m)}</div>`; window.scrollTo(0, 0); };
const go = h => { if (location.hash === h) route(); else location.hash = h; };

/* ---------- данные ---------- */
async function loadMe() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { ME = null; LIKED = new Set(); FOLLOWS = new Set(); return; }
  const uid = session.user.id;
  const [p, l, f] = await Promise.all([
    sb.from('profiles').select('*').eq('id', uid).maybeSingle(),
    sb.from('likes').select('track_id').eq('user_id', uid),
    sb.from('follows').select('artist_id').eq('follower_id', uid)]);
  ME = Object.assign({ id: uid, name: (session.user.email || '').split('@')[0], bio: '', avatar_path: null }, p.data || {}, { id: uid, email: session.user.email });
  LIKED = new Set((l.data || []).map(r => r.track_id));
  FOLLOWS = new Set((f.data || []).map(r => r.artist_id));
}
async function getTracks(q) { const { data, error } = await q; if (error) throw error; return data || []; }
const TV = () => sb.from('tracks_v').select('*');

/* ---------- разметка ---------- */
const avatar = (p, size = 40) => {
  const st = `width:${size}px;height:${size}px;`, path = p.avatar_path || p.artist_avatar;
  if (path) return `<span class="av" style="${st}"><img src="${esc(pub('avatars', path))}" alt=""></span>`;
  return `<span class="av" style="${st}background:${grad('u' + p.id)};font-size:${Math.round(size * .42)}px">${esc((p.name || p.artist_name || '?').slice(0, 1).toUpperCase())}</span>`;
};
const coverUrl = t => pub('covers', t.cover_path);
const payload = t => ({ id: t.id, title: t.title, artist: t.artist_name, artist_id: t.user_id, audio: pub('audio', t.audio_path), cover: coverUrl(t), g: grad('t' + t.id), dur: t.duration, ly: t.has_lyrics ? 1 : 0, liked: LIKED.has(t.id) ? 1 : 0, artist_url: '#/artist/' + t.user_id });
const attr = t => esc(JSON.stringify(payload(t)));
const coverStyle = t => t.cover_path ? `background-image:url('${esc(coverUrl(t))}');background-size:cover;background-position:center` : `background:${grad('t' + t.id)}`;
const likeBtn = t => `<button class="lk${LIKED.has(t.id) ? ' on' : ''}" data-like="${t.id}" aria-label="Нравится">${icon('heart')}<span data-likes="${t.id}">${t.likes}</span></button>`;
const playIcons = icon('play', 'i ic-play') + icon('pause', 'i ic-pause');
const card = t => `<div class="card t" data-id="${t.id}" data-track="${attr(t)}"><div class="cv" style="${coverStyle(t)}" data-play role="button" aria-label="Слушать"><span class="pl">${playIcons}</span></div>
  <h3>${esc(t.title)}</h3><p><a href="#/artist/${t.user_id}">${esc(t.artist_name)}</a></p><div class="ac">${likeBtn(t)}<span class="pc">${icon('play', 'i sm')}${fmtN(t.plays)}</span></div></div>`;
const row = (t, rank, extra = '') => `<div class="r t" data-id="${t.id}" data-track="${attr(t)}"><span class="rk">${rank != null ? '#' + rank : ''}</span>
  <div class="m" style="${coverStyle(t)}" data-play role="button" aria-label="Слушать"><span class="pl">${playIcons}</span></div>
  <div class="tt"><b>${esc(t.title)}</b><small><a href="#/artist/${t.user_id}">${esc(t.artist_name)}</a></small></div>
  <span class="pc">${fmtN(t.plays)}</span><span class="du">${fmtDur(t.duration)}</span>${likeBtn(t)}${extra}</div>`;
const empty = (text, cta = '') => `<div class="empty"><p>${esc(text)}</p>${cta}</div>`;
const sec = (title, right = '') => `<div class="sec"><h2>${esc(title)}</h2>${right}</div>`;
const followBtn = id => `<button class="fbtn${FOLLOWS.has(id) ? ' on' : ''}" data-follow="${id}">${FOLLOWS.has(id) ? 'Вы подписаны' : 'Подписаться'}</button>`;
const heroHtml = (a, tracks, label, extra = '', actions = null) => `<section class="hero">${avatar(a, 120)}<div class="hi"><small>${esc(label)}</small><h1>${esc(a.name)}</h1>
  <p>${fmtN(a.plays)} ${plural(a.plays, 'прослушивание', 'прослушивания', 'прослушиваний')} · ${a.cnt} ${plural(a.cnt, 'трек', 'трека', 'треков')}</p>${extra}
  <div class="hb">${tracks.length ? `<button class="btn" data-playlist="${esc(JSON.stringify(tracks.map(payload)))}">${icon('play', 'i sm')}Слушать</button>` : ''}
  ${actions != null ? actions : `<a class="ghost" href="#/artist/${a.id}">Профиль</a>`}</div></div></section>`;

/* ---------- рекомендации ---------- */
async function recommend(n) {
  let q = TV().order('created_at', { ascending: false }).limit(300);
  if (ME) q = q.neq('user_id', ME.id);
  const rows = await getTracks(q);
  let likedArtists = new Set();
  if (ME && LIKED.size) {
    const r = await sb.from('tracks_v').select('user_id').in('id', [...LIKED].slice(0, 200));
    likedArtists = new Set((r.data || []).map(x => x.user_id));
  }
  rows.forEach(t => {
    const age = Math.max(0, (Date.now() - new Date(t.created_at)) / 86400000);
    t._s = Math.log(1 + t.plays) + 1.5 * t.likes + 4 * Math.exp(-age / 7) + (FOLLOWS.has(t.user_id) ? 4 : 0)
      + (likedArtists.has(t.user_id) ? 2 : 0) - (LIKED.has(t.id) ? 3 : 0) + Math.random() * 1.5;
  });
  return rows.sort((a, b) => b._s - a._s).slice(0, n);
}

/* ---------- плеер ---------- */
const A = new Audio(); A.preload = 'auto';
let Q = [], qi = -1, shuffle = false, repeat = 0, counted = false;
const cur = () => Q[qi];
const playedKey = 'tusk_played';
function canCount(id) {
  try { const m = JSON.parse(localStorage.getItem(playedKey) || '{}'), now = Date.now(); if (m[id] && now - m[id] < 1800000) return false; m[id] = now;
    const ks = Object.keys(m); if (ks.length > 200) ks.sort((a, b) => m[a] - m[b]).slice(0, 100).forEach(k => delete m[k]);
    localStorage.setItem(playedKey, JSON.stringify(m)); } catch (e) {}
  return true;
}
function setQueue(list, i) { Q = list; load(i, true); }
function load(i, autoplay) {
  const t = Q[i]; if (!t) return;
  qi = i; counted = false; A.src = t.audio;
  el('player').classList.remove('off'); document.body.classList.add('has-player');
  el('ptitle').textContent = t.title;
  const a = el('partist'); a.textContent = t.artist; a.href = t.artist_url;
  el('pcover').style.cssText = t.cover ? "background:url('" + t.cover.replace(/'/g, '%27') + "') center/cover" : 'background:' + t.g;
  syncLike(); mark(); media();
  if (autoplay) A.play().catch(() => {});
}
function toggle() { if (!cur()) return; A.paused ? A.play().catch(() => {}) : A.pause(); }
function next(auto) {
  if (!Q.length) return;
  if (auto && repeat === 2) { A.currentTime = 0; A.play(); return; }
  let i;
  if (shuffle && Q.length > 1) { do { i = Math.floor(Math.random() * Q.length); } while (i === qi); }
  else { i = qi + 1; if (i >= Q.length) { if (repeat === 1 || !auto) i = 0; else { A.pause(); mark(); return; } } }
  load(i, true);
}
function prev() { if (A.currentTime > 3) { A.currentTime = 0; return; } load(qi > 0 ? qi - 1 : Q.length - 1, true); }
function mark() {
  const t = cur(), playing = !A.paused;
  el('player').classList.toggle('playing', playing);
  $$('.t').forEach(n => { const on = !!t && +n.dataset.id === t.id; n.classList.toggle('on', on); n.classList.toggle('playing', on && playing); });
}
function syncLike() { const t = cur(); el('plike').classList.toggle('on', !!(t && LIKED.has(t.id))); }
function media() {
  if (!('mediaSession' in navigator) || !cur()) return;
  const t = cur();
  navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, artwork: t.cover ? [{ src: t.cover, sizes: '700x700', type: 'image/jpeg' }] : [] });
}
if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  ms.setActionHandler('play', toggle); ms.setActionHandler('pause', toggle);
  ms.setActionHandler('previoustrack', prev); ms.setActionHandler('nexttrack', () => next(false));
}
A.addEventListener('timeupdate', () => {
  const t = cur(); if (!t) return;
  const d = A.duration || t.dur || 0;
  el('pfill').style.width = d ? (A.currentTime / d * 100) + '%' : '0';
  el('ptime').textContent = fmt(A.currentTime) + ' | ' + fmt(d);
  if (!counted && A.currentTime >= Math.min(15, (d || 30) / 2)) { counted = true; if (canCount(t.id)) sb.rpc('record_play', { p_track: t.id }); }
});
A.addEventListener('play', mark); A.addEventListener('pause', mark);
A.addEventListener('ended', () => next(true));
A.addEventListener('error', () => { el('ptitle').textContent = 'Не удалось воспроизвести файл'; mark(); });
el('pplay').onclick = toggle;
el('pnext').onclick = () => next(false);
el('pprev').onclick = prev;
el('pshuf').onclick = e => { shuffle = !shuffle; e.currentTarget.classList.toggle('on', shuffle); };
el('prep').onclick = e => { repeat = (repeat + 1) % 3; e.currentTarget.classList.toggle('on', repeat > 0); e.currentTarget.title = ['Повтор выключен', 'Повтор всех треков', 'Повтор трека'][repeat]; };
el('pseek').onclick = e => { const r = e.currentTarget.getBoundingClientRect(), d = A.duration || (cur() && cur().dur); if (d) A.currentTime = (e.clientX - r.left) / r.width * d; };
el('pvol').oninput = e => { A.volume = +e.target.value; };
el('plike').onclick = () => { if (cur()) toggleLike(cur().id); };

/* ---------- лайки и подписки ---------- */
async function toggleLike(id) {
  if (!ME) { flash('Войдите, чтобы ставить лайки.', 'err'); go('#/login'); return; }
  const on = !LIKED.has(id);
  const setUi = v => {
    v ? LIKED.add(id) : LIKED.delete(id);
    $$(`[data-like="${id}"]`).forEach(b => b.classList.toggle('on', v));
    $$(`[data-likes="${id}"]`).forEach(s => { s.textContent = Math.max(0, (+s.textContent || 0) + (v ? 1 : -1)); });
    syncLike();
  };
  setUi(on);
  const r = on ? await sb.from('likes').insert({ user_id: ME.id, track_id: id }) : await sb.from('likes').delete().eq('user_id', ME.id).eq('track_id', id);
  if (r.error) { setUi(!on); say('Не удалось сохранить лайк.'); }
}
async function toggleFollow(id) {
  if (!ME) { flash('Войдите, чтобы подписываться.', 'err'); go('#/login'); return; }
  if (id === ME.id) return;
  const on = !FOLLOWS.has(id);
  const r = on ? await sb.from('follows').insert({ follower_id: ME.id, artist_id: id }) : await sb.from('follows').delete().eq('follower_id', ME.id).eq('artist_id', id);
  if (r.error) { say('Не удалось изменить подписку.'); return; }
  on ? FOLLOWS.add(id) : FOLLOWS.delete(id);
  $$(`[data-follow="${id}"]`).forEach(b => { b.classList.toggle('on', on); b.textContent = on ? 'Вы подписаны' : 'Подписаться'; });
}

/* ---------- караоке ---------- */
const K = { id: null, lines: [], synced: false, idx: -1, cache: {} };
function parseLyrics(text) {
  const re = /\[(\d+):(\d+(?:[.:]\d+)?)\]/g, stamped = [], plain = [];
  text.split(/\r?\n/).forEach(raw => {
    const ts = [...raw.matchAll(re)], line = raw.replace(re, '').trim();
    if (ts.length) ts.forEach(m => stamped.push({ t: (+m[1]) * 60 + parseFloat(m[2].replace(':', '.')), s: line }));
    else if (!/^\[[a-z]+:.*\]$/i.test(raw.trim())) plain.push({ s: raw.trim() });
  });
  if (stamped.length >= 2) return { synced: true, lines: stamped.sort((a, b) => a.t - b.t) };
  return { synced: false, lines: plain.filter((l, i, a) => l.s !== '' || (i > 0 && a[i - 1].s !== '' && i < a.length - 1)) };
}
async function loadLyrics(t) {
  const box = el('klines');
  el('ktitle').textContent = t.title; el('kartist').textContent = t.artist;
  const bg = t.cover ? "url('" + t.cover.replace(/'/g, '%27') + "')" : t.g;
  el('kcover').style.cssText = 'background:' + bg + (t.cover ? ' center/cover' : '');
  el('kar').style.setProperty('--kbg', bg);
  K.id = t.id; K.idx = -1; K.lines = [];
  box.className = 'klines'; box.innerHTML = '<p class="knone">Загрузка…</p>';
  let d = K.cache[t.id];
  if (!d) {
    const r = await sb.from('tracks').select('lyrics,user_id').eq('id', t.id).maybeSingle();
    d = { lyrics: (r.data && r.data.lyrics) || '', can_edit: !!(ME && r.data && r.data.user_id === ME.id) };
    K.cache[t.id] = d;
  }
  if (!cur() || cur().id !== t.id || el('kar').hidden) return;
  const p = parseLyrics(d.lyrics);
  K.lines = p.lines; K.synced = p.synced;
  if (!p.lines.length) {
    box.innerHTML = '<p class="knone">Для этого трека текст не добавлен.' + (d.can_edit ? '<br><a href="#/lyrics/' + t.id + '">Добавить текст</a>' : '') + '</p>';
    return;
  }
  box.className = 'klines' + (p.synced ? '' : ' plain');
  box.innerHTML = (p.synced ? '' : '<p class="knote">Текст без меток времени — подсветки строк не будет</p>')
    + p.lines.map((l, i) => l.s === '' && !p.synced ? '<p class="kl gap"></p>' : `<p class="kl"${p.synced ? ' data-t="' + l.t + '"' : ''} data-i="${i}">${esc(l.s) || '♪'}</p>`).join('');
  syncKar(true);
}
function openKar() { const t = cur(); if (!t) return; el('kar').hidden = false; document.body.classList.add('kar-on'); el('pkar').classList.add('on'); loadLyrics(t); }
function closeKar() { el('kar').hidden = true; document.body.classList.remove('kar-on'); el('pkar').classList.remove('on'); }
function syncKar(force) {
  if (el('kar').hidden || !K.synced || !K.lines.length) return;
  const now = A.currentTime + 0.15; let idx = -1;
  for (let i = 0; i < K.lines.length; i++) { if (K.lines[i].t <= now) idx = i; else break; }
  if (idx === K.idx && !force) return;
  K.idx = idx;
  $$('#klines .kl').forEach((n, i) => { n.classList.toggle('cur', i === idx); n.classList.toggle('past', i < idx); });
  const c = $('#klines .kl.cur'); if (c) c.scrollIntoView({ block: 'center', behavior: force ? 'auto' : 'smooth' });
}
function kinit() { const t = cur(); el('pkar').classList.toggle('dim', !(t && t.ly)); if (!el('kar').hidden && t) loadLyrics(t); }
el('pkar').onclick = () => { el('kar').hidden ? openKar() : closeKar(); };
el('kclose').onclick = closeKar;
A.addEventListener('timeupdate', () => syncKar());

/* ---------- разметка текста по времени ---------- */
const LS = { box: null, lines: [], stamps: [], idx: 0 };
const stampFmt = t => String(Math.floor(t / 60)).padStart(2, '0') + ':' + (t % 60).toFixed(2).padStart(5, '0');
const lyricsLines = text => text.split(/\r?\n/).map(l => l.replace(/^(\s*\[\d+:\d+(?:[.:]\d+)?\])+/, '').trim()).filter(l => l !== '');
function lsRender() {
  const L = $('.lylines', LS.box);
  L.innerHTML = LS.lines.map((s, i) => `<div class="lyl${i === LS.idx ? ' now' : ''}${LS.stamps[i] != null ? ' done' : ''}"><span>${LS.stamps[i] != null ? stampFmt(LS.stamps[i]) : ''}</span>${esc(s)}</div>`).join('');
  const n = $('.now', L); if (n) n.scrollIntoView({ block: 'nearest' });
}
function lsOpen(btn) {
  const box = btn.closest('.lysync'), form = btn.closest('form'), ta = form.querySelector('textarea[name=lyrics]');
  const lines = lyricsLines(ta.value);
  if (!lines.length) { alert('Сначала вставьте текст песни.'); return; }
  let src = box.dataset.src;
  const f = form.querySelector('input[type=file][name=audio]');
  if (!src && f && f.files[0]) src = URL.createObjectURL(f.files[0]);
  if (!src) { alert('Сначала выберите аудиофайл.'); return; }
  A.pause();
  LS.box = box; LS.lines = lines; LS.stamps = []; LS.idx = 0;
  $('audio', box).src = src; $('.lypanel', box).hidden = false; lsRender();
}
function lsStamp() { if (!LS.box || LS.idx >= LS.lines.length) return; LS.stamps[LS.idx] = $('audio', LS.box).currentTime; LS.idx++; lsRender(); }
function lsClose() { if (!LS.box) return; $('audio', LS.box).pause(); $('.lypanel', LS.box).hidden = true; LS.box = null; }
const lsOpenNow = () => LS.box && !$('.lypanel', LS.box).hidden;
const lyricsEditor = (value = '', src = '') => `<label>Текст песни (необязательно)<textarea name="lyrics" rows="9" maxlength="20000" placeholder="Вставьте текст. Если добавить метки времени вида [01:23.45], включится караоке с подсветкой строк.">${esc(value)}</textarea></label>
  <div class="lysync" data-src="${esc(src)}"><button type="button" class="ghost" data-ly-open>⏱ Разметить по времени</button>
  <div class="lypanel" hidden><audio controls preload="metadata"></audio><div class="lylines"></div>
  <div class="lybtns"><button type="button" class="btn sm" data-ly-stamp>Метка на строку (Enter)</button><button type="button" class="ghost" data-ly-undo>Назад</button><button type="button" class="btn sm" data-ly-apply>Применить</button><button type="button" class="ghost" data-ly-close>Закрыть</button></div>
  <p class="muted">Включите трек и нажимайте «Метка» (или Enter) в момент, когда начинается очередная строка. Потом «Применить» — метки времени запишутся в текст.</p></div></div>`;
const cleanLyrics = s => { s = String(s || '').replace(/\r\n?/g, '\n').replace(/[^\P{C}\n\t]+/gu, '').slice(0, 20000).trim(); return s || null; };

/* ---------- файлы ---------- */
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)).replace(/-/g, '');
async function squareJpeg(file, size) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(bmp.width, bmp.height), c = document.createElement('canvas');
  c.width = c.height = size;
  c.getContext('2d').drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, size, size);
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Не удалось обработать картинку.')), 'image/jpeg', 0.86));
}
async function uploadFile(bucket, path, blob, type, onProg) {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) throw new Error('Сессия истекла, войдите заново.');
  return new Promise((res, rej) => {
    const x = new XMLHttpRequest(), fd = new FormData();
    fd.append('cacheControl', '31536000'); fd.append('', new Blob([blob], { type }));
    x.open('POST', `${SB_URL}/storage/v1/object/${bucket}/${path}`);
    x.setRequestHeader('Authorization', 'Bearer ' + session.access_token);
    x.setRequestHeader('apikey', CFG.SUPABASE_ANON_KEY);
    if (onProg) x.upload.onprogress = e => { if (e.lengthComputable) onProg(e.loaded / e.total * 100); };
    x.onload = () => { if (x.status < 300) return res(); let m = 'Не удалось загрузить файл.'; try { const j = JSON.parse(x.responseText); if (/size|exceed/i.test(j.message || '')) m = 'Файл больше допустимого размера.'; else if (/mime|type/i.test(j.message || '')) m = 'Этот формат файла не поддерживается.'; } catch (e) {} rej(new Error(m)); };
    x.onerror = () => rej(new Error('Ошибка сети при загрузке.'));
    x.send(fd);
  });
}
const AUDIO_MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac' };
const MAX_AUDIO = 50 * 1048576, MAX_IMG = 5 * 1048576;

/* ---------- оболочка: шапка, боковая панель, роутер ---------- */
function renderTop() {
  el('authbox').innerHTML = ME
    ? `<a class="btn sm" href="#/upload">${icon('up')}<span class="hm">Загрузить</span></a><a class="me" href="#/settings" title="Настройки аккаунта">${avatar(ME, 40)}<span class="hm">${esc(ME.name)}</span></a><button class="ghost" data-logout>Выйти</button>`
    : `<a class="ghost" href="#/login">Войти</a><a class="btn sm" href="#/register">Регистрация</a>`;
}
let sideCache = null, sideAt = 0;
async function renderSide() {
  if (!sideCache || Date.now() - sideAt > 60000) {
    const r = await sb.from('artist_stats').select('*').order('last_track', { ascending: false }).limit(4);
    sideCache = r.data || []; sideAt = Date.now();
  }
  el('side').innerHTML = (sideCache.length ? `<div class="box"><h3>Новые артисты</h3>${sideCache.map(a => `<div class="fr">${avatar(a, 36)}<a class="grow" href="#/artist/${a.id}">${esc(a.name)}<small>${a.cnt} ${plural(a.cnt, 'трек', 'трека', 'треков')}</small></a>${ME && ME.id === a.id ? '' : followBtn(a.id)}</div>`).join('')}<a class="more" href="#/artists">Все артисты</a></div>` : '')
    + `<div class="cta"><span class="tag">Для артистов</span><h3>Загрузи свой трек</h3><p>Выкладывай музыку и собирай слушателей. Достаточно названия, обложки и аудиофайла.</p><a class="btn wide" href="${ME ? '#/upload' : '#/register'}">${ME ? 'Загрузить трек' : 'Создать аккаунт'}</a></div>`;
}
const setActive = key => $$('[data-route]').forEach(a => a.classList.toggle('on', a.dataset.route === key));
function showFlash() { el('flash').innerHTML = pending.map(([m, t]) => `<div class="alert ${t}">${esc(m)}</div>`).join(''); pending = []; }
function needLogin(target) { if (ME) return false; flash('Войдите, чтобы продолжить.', 'err'); go('#/login?next=' + encodeURIComponent(target)); return true; }
function onSubmit(sel, fn) {
  const f = $(sel); if (!f) return;
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const b = $('button[type=submit]', f); if (b) b.disabled = true;
    try { await fn(new FormData(f), f); } catch (err) { say(err.message || String(err)); } finally { if (b) b.disabled = false; }
  });
}
function authErr(e) {
  const m = e.message || '';
  if (/Invalid login credentials/i.test(m)) return 'Неверная почта или пароль.';
  if (/Email not confirmed/i.test(m)) return 'Почта ещё не подтверждена: перейдите по ссылке из письма.';
  if (/already registered/i.test(m)) return 'Эта почта уже зарегистрирована.';
  if (/at least|weak/i.test(m)) return 'Пароль слишком простой: минимум 8 символов.';
  if (/rate limit|too many/i.test(m)) return 'Слишком много попыток или писем. Попробуйте позже.';
  if (/valid email|invalid.*email/i.test(m)) return 'Введите корректную почту.';
  return m || 'Не удалось выполнить действие.';
}
async function afterAuth(msg, to) { await loadMe(); renderTop(); sideAt = 0; flash(msg); go(to); }

let rid = 0;
async function route() {
  const my = ++rid;
  const [path, qs] = (location.hash || '#/').split('?'), params = new URLSearchParams(qs || '');
  const table = [
    [/^#\/?$/, 'home', viewHome], [/^#\/trends$/, 'trends', viewTrends], [/^#\/artists$/, 'artists', viewArtists],
    [/^#\/artist\/([0-9a-f-]{36})$/, 'artist', viewArtist], [/^#\/search$/, 'search', viewSearch], [/^#\/library$/, 'library', viewLibrary],
    [/^#\/my$/, 'my', viewMy], [/^#\/upload$/, 'upload', viewUpload], [/^#\/lyrics\/(\d+)$/, 'my', viewLyrics],
    [/^#\/settings$/, 'settings', viewSettings], [/^#\/login$/, 'login', viewLogin], [/^#\/register$/, 'register', viewRegister], [/^#\/rules$/, 'rules', viewRules]];
  let hit = null;
  for (const [re, key, fn] of table) { const m = path.match(re); if (m) { hit = [key, fn, m.slice(1)]; break; } }
  showFlash(); lsClose();
  document.title = 'TUSK';
  if (!hit) { setActive(''); el('content').innerHTML = empty('Страница не найдена.', '<a class="btn" href="#/">На главную</a>'); return; }
  setActive(hit[0]);
  el('content').innerHTML = '<div class="loading">Загрузка…</div>';
  window.scrollTo(0, 0);
  renderSide().catch(() => {});
  try {
    const r = await hit[1](...hit[2], params);
    if (my !== rid || r == null) return;
    const v = typeof r === 'string' ? { html: r } : r;
    el('content').innerHTML = v.html;
    if (v.title) document.title = v.title + ' — TUSK';
    mark();
    if (v.after) v.after();
  } catch (e) {
    if (my !== rid) return;
    el('content').innerHTML = empty('Не удалось загрузить данные. Проверьте config.js и выполните supabase/schema.sql. (' + (e.message || e) + ')');
  }
}

/* ---------- страницы ---------- */
const trackList = (ts, ranked) => ts.length ? `<div class="list" data-list>${ts.map((t, i) => row(t, ranked ? i + 1 : null)).join('')}</div>` : '';
const artistGrid = (as, withFollow = true) => `<div class="grid">${as.map(a => `<div class="acard"><a href="#/artist/${a.id}">${avatar(a, 96)}<h3>${esc(a.name)}</h3></a><p>${a.cnt != null ? a.cnt + ' ' + plural(a.cnt, 'трек', 'трека', 'треков') : ''}${a.fans != null ? ' · ' + a.fans + ' ' + plural(a.fans, 'подписчик', 'подписчика', 'подписчиков') : ''}</p>${withFollow && !(ME && ME.id === a.id) ? followBtn(a.id) : ''}</div>`).join('')}</div>`;

async function viewHome() {
  const [topR, newest, popular, recs] = await Promise.all([
    sb.from('artist_stats').select('*').order('plays', { ascending: false }).limit(1),
    getTracks(TV().order('created_at', { ascending: false }).limit(12)),
    getTracks(TV().order('plays', { ascending: false }).order('created_at', { ascending: false }).limit(8)),
    recommend(12)]);
  const top = (topR.data || [])[0];
  if (!top) return { title: 'Главная', html: `<section class="hero empty-hero"><div class="hi"><h1>Здесь зазвучит первая музыка</h1><p>На сайте пока нет ни одного трека. Загрузите свой — он сразу появится в рекомендациях и новинках.</p><div class="hb"><a class="btn" href="${ME ? '#/upload' : '#/register'}">${ME ? 'Загрузить трек' : 'Создать аккаунт'}</a></div></div></section>` };
  const heroTracks = await getTracks(TV().eq('user_id', top.id).order('plays', { ascending: false }).limit(50));
  const arrows = `<div class="arr"><button data-scroll="-1" aria-label="Назад">${icon('chev', 'i flip')}</button><button data-scroll="1" aria-label="Вперёд">${icon('chev')}</button></div>`;
  return { title: 'Главная', html: heroHtml(top, heroTracks, 'Артист дня')
    + (recs.length ? sec(ME ? 'Для вас' : 'Рекомендации', arrows) + `<div class="row" data-list>${recs.map(card).join('')}</div>` : '')
    + sec('Новинки') + `<div class="row" data-list>${newest.map(card).join('')}</div>`
    + sec('Популярное', '<a href="#/trends">Тренды недели</a>') + trackList(popular, true) };
}
async function viewTrends() {
  const r = await sb.rpc('trending', { p_days: 7, p_limit: 30 });
  if (r.error) throw r.error;
  const ids = (r.data || []).map(x => x.track_id);
  let ts = [];
  if (ids.length) { const by = {}; (await getTracks(TV().in('id', ids))).forEach(t => { by[t.id] = t; }); ts = ids.map(id => by[id]).filter(Boolean); }
  return { title: 'Тренды', html: sec('Тренды недели') + (ts.length ? trackList(ts, true) : empty('За последнюю неделю ещё никто ничего не слушал. Включите любой трек — и он появится здесь.')) };
}
async function viewArtists() {
  const r = await sb.from('artist_stats').select('*').order('plays', { ascending: false }).limit(100);
  if (r.error) throw r.error;
  return { title: 'Артисты', html: sec('Артисты') + (r.data.length ? artistGrid(r.data) : empty('Пока нет артистов с треками.')) };
}
async function viewArtist(id) {
  const [pr, ts, fans] = await Promise.all([
    sb.from('profiles').select('*').eq('id', id).maybeSingle(),
    getTracks(TV().eq('user_id', id).order('created_at', { ascending: false }).limit(100)),
    sb.from('follows').select('*', { count: 'exact', head: true }).eq('artist_id', id)]);
  if (!pr.data) return { html: empty('Такого артиста нет.', '<a class="btn" href="#/artists">Все артисты</a>') };
  const a = Object.assign({}, pr.data, { cnt: ts.length, plays: ts.reduce((s, t) => s + t.plays, 0) });
  const n = fans.count || 0, mine = ME && ME.id === id;
  const extra = `<p>${n} ${plural(n, 'подписчик', 'подписчика', 'подписчиков')}</p>` + (a.bio ? `<p class="bio">${esc(a.bio).replace(/\n/g, '<br>')}</p>` : '');
  const actions = mine ? '<a class="ghost" href="#/settings">Редактировать профиль</a>' : followBtn(id);
  return { title: a.name, html: heroHtml(a, ts, 'Артист', extra, actions) + sec('Треки')
    + (ts.length ? trackList(ts) : empty('Артист ещё не загрузил ни одного трека.', mine ? '<a class="btn" href="#/upload">Загрузить трек</a>' : '')) };
}
async function viewSearch(params) {
  const q = (params.get('q') || '').trim(), safe = q.replace(/[%,()*\\"'_:]/g, ' ').replace(/\s+/g, ' ').trim();
  el('sform').q.value = q;
  if (!safe) return { title: 'Поиск', html: sec('Поиск') + empty('Введите название трека или имя артиста.') };
  const [ts, ar] = await Promise.all([
    getTracks(TV().or(`title.ilike.*${safe}*,artist_name.ilike.*${safe}*`).order('plays', { ascending: false }).limit(40)),
    sb.from('artist_stats').select('*').ilike('name', `*${safe}*`).limit(12)]);
  const as = ar.data || [];
  return { title: 'Поиск: ' + q, html: sec('Результаты: ' + q) + (!ts.length && !as.length ? empty('Ничего не найдено. Попробуйте другой запрос.') : '')
    + (as.length ? sec('Артисты') + artistGrid(as, false) : '') + (ts.length ? sec('Треки') + trackList(ts) : '') };
}
async function viewLibrary() {
  if (needLogin('#/library')) return;
  const ts = LIKED.size ? await getTracks(TV().in('id', [...LIKED]).order('created_at', { ascending: false }).limit(300)) : [];
  const fo = FOLLOWS.size ? (await sb.from('profiles').select('*').in('id', [...FOLLOWS])).data || [] : [];
  return { title: 'Избранное', html: sec('Понравившиеся треки') + (ts.length ? trackList(ts) : empty('Нажмите ♡ у трека, и он появится здесь.'))
    + (fo.length ? sec('Ваши подписки') + artistGrid(fo.map(a => Object.assign({}, a, { cnt: null, fans: null }))) : '') };
}
async function viewMy() {
  if (needLogin('#/my')) return;
  const ts = await getTracks(TV().eq('user_id', ME.id).order('created_at', { ascending: false }).limit(500));
  const extra = t => `<a class="ghost" href="#/lyrics/${t.id}">${t.has_lyrics ? 'Текст ✓' : 'Добавить текст'}</a><button class="ghost" data-del="${t.id}" aria-label="Удалить">${icon('trash')}</button>`;
  return { title: 'Мои треки', html: sec('Мои треки', '<a class="btn sm" href="#/upload">Загрузить ещё</a>')
    + (ts.length ? `<div class="list" data-list>${ts.map(t => row(t, null, extra(t))).join('')}</div>` : empty('Вы ещё ничего не загрузили.', '<a class="btn" href="#/upload">Загрузить трек</a>')) };
}
async function delTrack(id) {
  if (!confirm('Удалить этот трек навсегда?')) return;
  const { data } = await sb.from('tracks').select('audio_path,cover_path').eq('id', id).maybeSingle();
  const { error } = await sb.from('tracks').delete().eq('id', id);
  if (error) { say('Не удалось удалить трек.'); return; }
  if (data) { await sb.storage.from('audio').remove([data.audio_path]); if (data.cover_path) await sb.storage.from('covers').remove([data.cover_path]); }
  if (cur() && cur().id === id) { A.pause(); }
  flash('Трек удалён.'); sideAt = 0; route();
}
async function viewUpload() {
  if (needLogin('#/upload')) return;
  return { title: 'Загрузить трек', html: `<div class="formbox wide"><h1>Загрузить трек</h1><form id="fup"><input type="hidden" name="duration" value="0">
    <div class="up"><label class="cover-pick"><span class="cp" data-preview-box>Обложка<small>JPG, PNG, WebP</small></span><input type="file" name="cover" accept="image/jpeg,image/png,image/webp" required data-preview></label>
    <div class="grow"><label>Название трека<input name="title" required maxlength="120"></label>
    <label>Аудиофайл (mp3, m4a, wav, ogg, flac — до 50 МБ)<input type="file" name="audio" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.flac" required></label></div></div>
    ${lyricsEditor()}<p class="muted">Загружая трек, вы подтверждаете, что у вас есть права на эту музыку.</p>
    <progress class="prog" value="0" max="100" hidden></progress><button class="btn wide" type="submit">Опубликовать</button></form></div>`,
    after() {
      onSubmit('#fup', async (fd, f) => {
        const title = (fd.get('title') || '').trim(), audio = fd.get('audio'), cover = fd.get('cover');
        if (!title || title.length > 120) throw new Error('Название трека: от 1 до 120 символов.');
        if (!audio || !audio.size) throw new Error('Выберите аудиофайл.');
        const ext = (audio.name.split('.').pop() || '').toLowerCase();
        if (!AUDIO_MIME[ext]) throw new Error('Допустимы форматы mp3, m4a, aac, wav, ogg, flac.');
        if (audio.size > MAX_AUDIO) throw new Error('Аудио больше 50 МБ.');
        if (!cover || !cover.size || !/^image\/(jpeg|png|webp)$/.test(cover.type)) throw new Error('Обложка: нужна картинка JPG, PNG или WebP.');
        if (cover.size > MAX_IMG * 4) throw new Error('Обложка слишком большая.');
        const pr = $('progress', f); pr.hidden = false; pr.value = 0;
        const cpath = `${ME.id}/${uuid()}.jpg`, apath = `${ME.id}/${uuid()}.${ext}`;
        await uploadFile('covers', cpath, await squareJpeg(cover, 700), 'image/jpeg');
        try { await uploadFile('audio', apath, audio, AUDIO_MIME[ext], p => { pr.value = p; }); }
        catch (e) { await sb.storage.from('covers').remove([cpath]); throw e; }
        const dur = Math.max(0, Math.min(7200, parseInt(fd.get('duration'), 10) || 0));
        const { error } = await sb.from('tracks').insert({ user_id: ME.id, title, audio_path: apath, cover_path: cpath, lyrics: cleanLyrics(fd.get('lyrics')), duration: dur });
        if (error) { await sb.storage.from('covers').remove([cpath]); await sb.storage.from('audio').remove([apath]); throw error; }
        flash('Трек «' + title + '» опубликован и уже попадает в рекомендации.'); sideAt = 0; go('#/artist/' + ME.id);
      });
    } };
}
async function viewLyrics(id) {
  if (needLogin('#/lyrics/' + id)) return;
  const { data: t } = await sb.from('tracks').select('id,title,audio_path,lyrics').eq('id', id).eq('user_id', ME.id).maybeSingle();
  if (!t) { flash('Трек не найден.', 'err'); go('#/my'); return; }
  return { title: 'Текст трека', html: `<div class="formbox wide"><h1>Текст: ${esc(t.title)}</h1><form id="fly">${lyricsEditor(t.lyrics || '', pub('audio', t.audio_path))}<button class="btn wide" type="submit">Сохранить текст</button></form></div>`,
    after() {
      onSubmit('#fly', async fd => {
        const { error } = await sb.from('tracks').update({ lyrics: cleanLyrics(fd.get('lyrics')) }).eq('id', id);
        if (error) throw error;
        delete K.cache[id]; flash('Текст сохранён.'); go('#/my');
      });
    } };
}
async function viewSettings() {
  if (needLogin('#/settings')) return;
  return { title: 'Настройки аккаунта', html: `<div class="formbox wide"><h1>Аккаунт</h1>
    <form id="fprof" class="card-form"><h2>Профиль</h2><div class="up"><label class="cover-pick round"><span class="cp" data-preview-box>${avatar(ME, 120)}</span><input type="file" name="avatar" accept="image/jpeg,image/png,image/webp" data-preview></label>
    <div class="grow"><label>Имя или псевдоним<input name="name" value="${esc(ME.name)}" required maxlength="40"></label><label>О себе<textarea name="bio" rows="4" maxlength="500">${esc(ME.bio)}</textarea></label>
    ${ME.avatar_path ? '<label class="chk"><input type="checkbox" name="remove_avatar" value="1"> Удалить фото</label>' : ''}</div></div>
    <p class="muted">Почта: ${esc(ME.email)}</p><button class="btn" type="submit">Сохранить</button></form>
    <form id="fpass" class="card-form"><h2>Смена пароля</h2><label>Текущий пароль<input type="password" name="current" required autocomplete="current-password"></label>
    <label>Новый пароль (от 8 символов)<input type="password" name="new" required minlength="8" autocomplete="new-password"></label><button class="btn" type="submit">Изменить пароль</button></form>
    <form id="fdel" class="card-form danger"><h2>Удаление аккаунта</h2><p class="muted">Будут удалены профиль и все ваши треки. Это необратимо.</p>
    <label>Пароль для подтверждения<input type="password" name="current" required autocomplete="current-password"></label><button class="ghost" type="submit">Удалить аккаунт</button></form></div>`,
    after() {
      const reauth = async pw => { const { error } = await sb.auth.signInWithPassword({ email: ME.email, password: pw }); if (error) throw new Error('Пароль неверный.'); };
      onSubmit('#fprof', async fd => {
        const name = (fd.get('name') || '').trim(), bio = (fd.get('bio') || '').trim(), file = fd.get('avatar');
        if (name.length < 2 || name.length > 40) throw new Error('Имя: от 2 до 40 символов.');
        if (bio.length > 500) throw new Error('О себе: не больше 500 символов.');
        let avatarPath = ME.avatar_path;
        if (file && file.size) {
          if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Фото: нужна картинка JPG, PNG или WebP.');
          const path = `${ME.id}/${uuid()}.jpg`;
          await uploadFile('avatars', path, await squareJpeg(file, 400), 'image/jpeg');
          if (ME.avatar_path) await sb.storage.from('avatars').remove([ME.avatar_path]);
          avatarPath = path;
        } else if (fd.get('remove_avatar')) { if (ME.avatar_path) await sb.storage.from('avatars').remove([ME.avatar_path]); avatarPath = null; }
        const { error } = await sb.from('profiles').update({ name, bio, avatar_path: avatarPath }).eq('id', ME.id);
        if (error) throw error;
        await loadMe(); renderTop(); sideAt = 0; flash('Профиль сохранён.'); route();
      });
      onSubmit('#fpass', async fd => {
        const nw = fd.get('new') || '';
        if (nw.length < 8) throw new Error('Новый пароль: не короче 8 символов.');
        await reauth(fd.get('current'));
        const { error } = await sb.auth.updateUser({ password: nw });
        if (error) throw new Error(authErr(error));
        flash('Пароль изменён.'); route();
      });
      onSubmit('#fdel', async fd => {
        if (!confirm('Удалить аккаунт и все треки навсегда?')) return;
        await reauth(fd.get('current'));
        const { data: tr } = await sb.from('tracks').select('audio_path,cover_path').eq('user_id', ME.id);
        const au = (tr || []).map(t => t.audio_path), cv = (tr || []).map(t => t.cover_path).filter(Boolean);
        if (au.length) await sb.storage.from('audio').remove(au);
        if (cv.length) await sb.storage.from('covers').remove(cv);
        if (ME.avatar_path) await sb.storage.from('avatars').remove([ME.avatar_path]);
        const { error } = await sb.rpc('delete_my_account');
        if (error) throw error;
        await sb.auth.signOut(); A.pause(); await loadMe(); renderTop(); sideAt = 0; flash('Аккаунт удалён.'); go('#/');
      });
    } };
}
async function viewLogin(params) {
  if (ME) { go('#/'); return; }
  return { title: 'Вход', html: `<div class="formbox"><h1>Вход</h1><form id="flog"><label>Почта<input type="email" name="email" required autocomplete="email"></label>
    <label>Пароль<input type="password" name="password" required autocomplete="current-password"></label><button class="btn wide" type="submit">Войти</button></form>
    <p class="muted">Нет аккаунта? <a href="#/register">Зарегистрироваться</a></p></div>`,
    after() {
      onSubmit('#flog', async fd => {
        const { error } = await sb.auth.signInWithPassword({ email: (fd.get('email') || '').trim().toLowerCase(), password: fd.get('password') });
        if (error) throw new Error(authErr(error));
        const next = params.get('next');
        await afterAuth('Добро пожаловать!', next && next.startsWith('#/') ? next : '#/');
      });
    } };
}
async function viewRegister() {
  if (ME) { go('#/'); return; }
  return { title: 'Регистрация', html: `<div class="formbox"><h1>Регистрация</h1><form id="freg"><label>Имя или псевдоним<input name="name" required minlength="2" maxlength="40" autocomplete="nickname"></label>
    <label>Почта<input type="email" name="email" required autocomplete="email"></label><label>Пароль (от 8 символов)<input type="password" name="password" required minlength="8" autocomplete="new-password"></label>
    <button class="btn wide" type="submit">Создать аккаунт</button></form><p class="muted">Уже есть аккаунт? <a href="#/login">Войти</a></p></div>`,
    after() {
      onSubmit('#freg', async fd => {
        const name = (fd.get('name') || '').trim(), email = (fd.get('email') || '').trim().toLowerCase(), password = fd.get('password') || '';
        if (name.length < 2 || name.length > 40) throw new Error('Имя или псевдоним: от 2 до 40 символов.');
        if (password.length < 8) throw new Error('Пароль должен быть не короче 8 символов.');
        const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: location.origin + location.pathname } });
        if (error) throw new Error(authErr(error));
        if (data.session) { await afterAuth('Добро пожаловать в TUSK! Заполните профиль или сразу загрузите трек.', '#/settings'); return; }
        if (data.user && data.user.identities && data.user.identities.length === 0) throw new Error('Эта почта уже зарегистрирована.');
        flash('Аккаунт создан. Мы отправили письмо — перейдите по ссылке в нём, затем войдите.'); go('#/login');
      });
    } };
}
function viewRules() {
  const c = esc(CFG.CONTACT || '');
  return { title: 'Правила и жалобы', html: `<div class="prose"><h1>Правила и жалобы</h1><h2>Что можно загружать</h2>
    <p>Только музыку, на которую у вас есть права: вы автор или у вас есть разрешение правообладателя. Нельзя загружать чужие треки, контент, нарушающий закон, а также материалы, разжигающие ненависть или содержащие насилие над детьми.</p>
    <h2>Ответственность</h2><p>Пользователь, загрузивший трек, отвечает за него сам. Мы можем удалить любой трек или аккаунт, если он нарушает правила или на него поступила жалоба правообладателя.</p>
    <h2>Как пожаловаться</h2><p>Если вы считаете, что трек нарушает ваши права или правила сайта, напишите на <b>${c}</b>: укажите ссылку на страницу артиста, название трека и подтверждение, что вы правообладатель. Мы рассмотрим обращение и при необходимости удалим трек.</p>
    <p class="muted">Это общий шаблон. Для коммерческого проекта согласуйте текст с юристом.</p></div>` };
}

/* ---------- события ---------- */
document.addEventListener('click', e => {
  const t = e.target;
  const pl = t.closest('[data-playlist]');
  if (pl) { try { const list = JSON.parse(pl.dataset.playlist); if (list.length) setQueue(list, 0); } catch (err) {} return; }
  const rw = t.closest('.t');
  if (rw && (t.closest('[data-play]') || (rw.classList.contains('r') && !t.closest('a,button,input,form')))) {
    const box = rw.closest('[data-list]') || rw.parentNode, nodes = $$('.t[data-track]', box);
    const tracks = nodes.map(n => JSON.parse(n.dataset.track)), idx = nodes.indexOf(rw);
    if (cur() && cur().id === tracks[idx].id) toggle(); else setQueue(tracks, idx);
    return;
  }
  const lb = t.closest('[data-like]'); if (lb) { toggleLike(+lb.dataset.like); return; }
  const fb = t.closest('[data-follow]'); if (fb) { toggleFollow(fb.dataset.follow); return; }
  const kl = t.closest('.kl[data-t]'); if (kl) { A.currentTime = +kl.dataset.t; A.play().catch(() => {}); return; }
  const lo = t.closest('[data-ly-open]'); if (lo) { lsOpen(lo); return; }
  if (t.closest('[data-ly-stamp]')) { lsStamp(); return; }
  if (t.closest('[data-ly-undo]')) { if (LS.box && LS.idx > 0) { LS.idx--; LS.stamps[LS.idx] = null; lsRender(); } return; }
  if (t.closest('[data-ly-apply]')) {
    if (LS.box) { const ta = LS.box.closest('form').querySelector('textarea[name=lyrics]'); ta.value = LS.lines.map((l, i) => LS.stamps[i] != null ? '[' + stampFmt(LS.stamps[i]) + ']' + l : l).join('\n'); lsClose(); }
    return;
  }
  if (t.closest('[data-ly-close]')) { lsClose(); return; }
  const dl = t.closest('[data-del]'); if (dl) { delTrack(+dl.dataset.del); return; }
  if (t.closest('[data-logout]')) { sb.auth.signOut().then(loadMe).then(() => { renderTop(); sideAt = 0; flash('Вы вышли из аккаунта.'); go('#/'); }); return; }
  const sc = t.closest('[data-scroll]');
  if (sc) { const r = sc.closest('.sec').nextElementSibling; if (r) r.scrollBy({ left: +sc.dataset.scroll * 400, behavior: 'smooth' }); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !el('kar').hidden) { closeKar(); return; }
  if (e.key === 'Enter' && lsOpenNow() && !e.target.closest('textarea,input,a')) { e.preventDefault(); lsStamp(); return; }
  if (lsOpenNow()) return;
  if (e.code === 'Space' && !e.target.closest('input,textarea,button,select,a') && cur()) { e.preventDefault(); toggle(); }
});
document.addEventListener('change', e => {
  const i = e.target;
  if (i.matches('input[type=file][data-preview]') && i.files[0]) {
    const box = i.closest('label').querySelector('[data-preview-box]');
    box.innerHTML = ''; box.style.backgroundImage = "url('" + URL.createObjectURL(i.files[0]) + "')";
  }
  if (i.matches('input[name=audio]') && i.files[0]) {
    const a = new Audio(); a.preload = 'metadata'; a.src = URL.createObjectURL(i.files[0]);
    a.onloadedmetadata = () => { const d = $('input[name=duration]', i.form); if (d) d.value = Math.round(a.duration) || 0; URL.revokeObjectURL(a.src); };
  }
});
el('sform').addEventListener('submit', e => { e.preventDefault(); const q = el('sform').q.value.trim(); go('#/search' + (q ? '?q=' + encodeURIComponent(q) : '')); });
window.addEventListener('hashchange', route);

/* ---------- запуск ---------- */
(async () => {
  const fromEmail = /[#&](access_token|error_description)=/.test(location.hash);
  try { await loadMe(); } catch (e) {}
  if (fromEmail) {
    history.replaceState(null, '', location.pathname + location.search + '#/');
    flash(ME ? 'Почта подтверждена, вы вошли в аккаунт.' : 'Ссылка из письма недействительна или устарела.', ME ? 'ok' : 'err');
  }
  renderTop(); route();
})();
})();
