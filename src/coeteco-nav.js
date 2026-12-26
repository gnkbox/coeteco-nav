/*
 * コエテコ講座ナビ (coeteco-nav)
 * コエテコカレッジの受講ページで実行するブックマークレット。
 * ログイン中の受講ページからレッスン一覧を読み取り、ページの上に目次を重ねて表示する。
 * 記録(チェック・視聴日・★・メモ)は、このブラウザの college.coeteco.jp 用の保存領域
 * (localStorage)にだけ保存し、外部には一切送信しない。
 * 非公式ツール。コエテコカレッジ/GMOメディア株式会社とは関係ありません。
 */
(() => {
  const KEY = 'cnav:v1';
  const HOST_ID = 'cnav-host';

  if (!/(^|\.)college\.coeteco\.jp$/.test(location.hostname)) {
    alert('コエテコカレッジ(college.coeteco.jp)のページを開いてから押してください。');
    return;
  }
  const prev = document.getElementById(HOST_ID);
  if (prev) { prev.shadowRoot.getElementById('x').click(); return; } // もう一度押すと閉じる(✕ と同じ後始末をする)

  /* ---------- 保存 ---------- */
  let S = null;
  try { S = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
  S = Object.assign({ courses: {}, order: [], d: {}, h: {}, n: {}, f: {}, cc: [], ch: [] }, S || {});
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e) { toast('保存できませんでした。ブラウザの保存領域がいっぱいかもしれません。'); }
  };

  /* ---------- 読み取り ---------- */
  const norm = s => (s || '').replace(/[\s\u3000]+/g, ' ').trim();
  const NUM = '[0-9０-９一二三四五六七八九十百]+';

  function parseClassroom(doc, url) {
    const m = String(url).match(/\/mypage\/classrooms\/(\d+)/);
    if (!m) return null;
    const cid = m[1];
    const seen = new Set();
    const ls = [];
    doc.querySelectorAll('li').forEach(li => {
      const a = li.querySelector('a[href*="/video_section/"]');
      if (!a) return;
      // 入れ子の li は内側だけを使う
      if ([...li.querySelectorAll('li')].some(x => x.querySelector('a[href*="/video_section/"]'))) return;
      const sm = (a.getAttribute('href') || '').match(/\/classrooms\/\d+\/video_section\/(\d+)/);
      if (!sm || seen.has(sm[1])) return;
      seen.add(sm[1]);
      const p = li.querySelector('p');
      const title = norm(p ? p.textContent : a.textContent);
      const text = norm(li.textContent);
      const mm = text.match(/視聴時間\s*[:：]?\s*(\d+)\s*分/) || text.match(/(\d+)\s*分/);
      const dd = li.querySelector('dd');
      ls.push([sm[1], title, mm ? +mm[1] : 0, dd ? norm(dd.textContent) : '']);
    });
    if (!ls.length) return null;
    const h = doc.querySelector('main h3') || doc.querySelector('h3');
    const title = norm(h ? h.textContent : doc.title) || ('講座 ' + cid);
    return { id: cid, title, url: '/mypage/classrooms/' + cid, ls, at: Date.now() };
  }

  function addCourse(c) {
    if (!c) return false;
    S.courses[c.id] = c;
    if (!S.order.includes(c.id)) S.order.push(c.id);
    save();
    return true;
  }

  async function importAll() {
    toast('受講中の講座を読み込んでいます…');
    try {
      const html = await (await fetch('/mypage/classrooms', { credentials: 'same-origin' })).text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const ids = [...new Set([...doc.querySelectorAll('a[href]')]
        .map(a => ((a.getAttribute('href') || '').match(/^(?:https:\/\/college\.coeteco\.jp)?\/mypage\/classrooms\/(\d+)\/?(?:[?#].*)?$/) || [])[1])
        .filter(Boolean))];
      if (!ids.length) { toast('講座が見つかりませんでした。各講座の受講ページでこのボタンを押してください。'); return; }
      let n = 0;
      for (const id of ids) {
        const u = '/mypage/classrooms/' + id;
        const t = await (await fetch(u, { credentials: 'same-origin' })).text();
        if (addCourse(parseClassroom(new DOMParser().parseFromString(t, 'text/html'), u))) n++;
      }
      toast(n ? n + '講座を取り込みました。' : '読み取れる講座がありませんでした。');
      draw();
    } catch (e) {
      toast('読み込みに失敗しました。ログインしているか確認してください。');
    }
  }

  /* ---------- 便利関数 ---------- */
  const esc = s => String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const md = s => { const p = s.split('-'); return +p[1] + '/' + (+p[2]); };
  function split(t) {
    let m = t.match(new RegExp('^(.*?)\\s*(第\\s*' + NUM + '\\s*節)\\s*(.*)$'));
    if (m && m[1]) return [m[1], m[2], m[3] || t];
    m = t.match(new RegExp('^((?:序章|終章|第\\s*' + NUM + '\\s*章)\\S*)\\s+(.+)$'));
    if (m) return [m[1], '', m[2]];
    return ['レッスン', '', t];
  }
  const lessons = () => S.order.filter(id => S.courses[id]).flatMap(cid =>
    S.courses[cid].ls.map(x => { const [ch, sec, nm] = split(x[1]); return { id: x[0], c: cid, ch, sec, nm, m: x[2], ds: x[3], v: S.courses[cid].url + '/video_section/' + x[0] }; }));

  /* ---------- 画面 ---------- */
  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;';
  const root = host.attachShadow({ mode: 'open' });
  document.body.appendChild(host);
  const prevOverflow = document.documentElement.style.overflow;
  document.documentElement.style.overflow = 'hidden';
  const close = () => { host.remove(); document.documentElement.style.overflow = prevOverflow; document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);

  root.innerHTML = `<style>
:host{all:initial}
*{box-sizing:border-box;min-width:0}
.wrap{position:absolute;inset:0;overflow:auto;-webkit-overflow-scrolling:touch;background:#f6f5f2;color:#17181a;font:16px/1.55 "Hiragino Sans","Noto Sans JP",system-ui,sans-serif;color-scheme:light}
@media (prefers-color-scheme:dark){.wrap{background:#121314;color:#ecebe7;color-scheme:dark}}
.w{max-width:860px;margin:0 auto}
header{background:#17181a;color:#f3f1ec;padding:16px 16px 18px;position:relative}
h1{font-size:26px;line-height:1.1;margin:0 44px 12px 0;font-weight:900}h1 b{color:#e2402a}
.x{position:absolute;top:10px;right:10px;width:44px;height:44px;border:0;border-radius:22px;background:#2c2e32;color:#fff;font-size:20px;cursor:pointer}
.prog{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px}
.pc{background:#24262a;border-radius:10px;padding:10px 12px}.pc .n{font-size:13px;color:#cfcdc7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pc .v{font-size:22px;font-weight:900;line-height:1.1}.pc .v small{font-size:12px;color:#a9a7a1;font-weight:500}
.bar{height:6px;background:#3a3c41;border-radius:3px;margin-top:6px;overflow:hidden}.bar i{display:block;height:100%;background:#e2402a}
.next{margin-top:12px;display:flex;gap:10px;align-items:center;background:#e2402a;color:#fff;border-radius:10px;padding:10px 14px;text-decoration:none}
.next span{flex:1;font-size:14px;line-height:1.35}.next b{display:block;font-size:16px}
.tools{position:sticky;top:0;z-index:2;background:inherit;padding:10px 16px;border-bottom:1px solid rgba(128,128,128,.25)}
.wrap .tools{background:#f6f5f2}@media (prefers-color-scheme:dark){.wrap .tools{background:#121314}}
input[type=search]{width:100%;font:inherit;font-size:16px;padding:10px 12px;border:1px solid rgba(128,128,128,.35);border-radius:10px;background:transparent;color:inherit}
main{padding:4px 16px 24px}.cnt{font-size:14px;opacity:.7;margin:6px 0}
details{border:1px solid rgba(128,128,128,.25);border-radius:12px;margin:10px 0;overflow:hidden;background:rgba(255,255,255,.6)}
@media (prefers-color-scheme:dark){details{background:#1c1d20}}
summary{list-style:none;cursor:pointer;padding:12px 14px;display:flex;gap:10px;align-items:baseline}summary::-webkit-details-marker{display:none}
summary .t{flex:1;font-weight:700;line-height:1.35}summary .c{font-size:13px;opacity:.7;white-space:nowrap}
details.crs{border:0;background:none;overflow:visible;margin:14px 0 4px}
details.crs>summary{background:#17181a;color:#f3f1ec;border-radius:12px;padding:14px 16px;align-items:center}
details.crs>summary .t{font-size:17px;font-weight:900}details.crs>summary .c{opacity:.85}
details.crs>summary::after{content:"▾"}details.crs:not([open])>summary::after{content:"▸"}
details.done:not(.crs){background:rgba(128,128,128,.15)}details.done:not(.crs)>summary .t{opacity:.6}
details.done>summary .c{color:#1f9d5c;opacity:1;font-weight:700}details.done>summary .c::before{content:"✓ "}
details.crs.done>summary{background:#6f7175}
.l{display:grid;grid-template-columns:44px minmax(0,1fr) 44px 44px;align-items:center;border-top:1px solid rgba(128,128,128,.2)}
.l.done{background:rgba(128,128,128,.15)}.l.done .nm{opacity:.55;text-decoration:line-through}
.ck,.st{width:44px;height:44px;border:0;background:none;cursor:pointer;display:grid;place-items:center;padding:0;color:inherit}
.ck i{width:22px;height:22px;border:2px solid currentColor;opacity:.6;border-radius:6px;display:grid;place-items:center;font-style:normal;font-size:14px;color:inherit}
.l.done .ck i{background:#1f9d5c;border-color:#1f9d5c;color:#fff;opacity:1}.l.done .ck i::after{content:"✓"}
.st{font-size:20px;opacity:.25}.l.fav .st{opacity:1;color:#e2402a}
.pl{width:44px;height:44px;display:grid;place-items:center;color:#e2402a;text-decoration:none;font-size:18px}
.bd{padding:8px 2px;cursor:pointer}.nm{line-height:1.4;font-size:15px}.mt{font-size:12px;opacity:.7}.mt em{font-style:normal;color:#e2402a;margin-left:6px}.mt em.dt{color:#1f9d5c}
.pn{grid-column:1/-1;padding:0 12px 12px 44px;display:none}.l.open .pn{display:block}
.ds{font-size:14px;line-height:1.6;margin:2px 0 8px;padding:8px 10px;border-radius:8px;background:rgba(128,128,128,.12)}
.hist{font-size:13px;opacity:.75;margin-bottom:6px}
textarea{width:100%;min-height:72px;font:inherit;font-size:16px;border:1px solid rgba(128,128,128,.35);border-radius:8px;padding:8px;background:transparent;color:inherit}
mark{background:#fde9e5;color:inherit;border-radius:2px}
.empty{padding:28px 8px;text-align:center;line-height:1.7}
footer{padding:16px 16px 60px;font-size:14px;line-height:1.7;border-top:1px solid rgba(128,128,128,.25)}
button.b{font:inherit;font-size:14px;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit;border-radius:8px;padding:9px 14px;min-height:44px;margin:6px 6px 0 0;cursor:pointer}
button.b.p{background:#e2402a;border-color:#e2402a;color:#fff;font-weight:700}button.b.arm{background:#e2402a;color:#fff;border-color:#e2402a}
.cl{display:flex;align-items:center;gap:6px;padding:4px 0;border-bottom:1px solid rgba(128,128,128,.15)}.cl span{flex:1}
.toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#17181a;color:#fff;padding:10px 16px;border-radius:10px;font-size:14px;max-width:90%;opacity:0;transition:opacity .2s;pointer-events:none}.toast.on{opacity:1}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
</style>
<div class="wrap">
<header><div class="w"><h1>コエテコ<b>講座ナビ</b></h1><button class="x" id="x" aria-label="閉じる">✕</button>
<div class="prog" id="prog"></div><a class="next" id="next" target="_blank" rel="noopener"><span></span>›</a></div></header>
<div class="tools"><div class="w"><input id="q" type="search" placeholder="検索(レッスン名・説明・メモ)" aria-label="検索"></div></div>
<main><div class="w"><p class="cnt" id="cnt"></p><div id="list"></div></div></main>
<footer><div class="w">
<p>▶でその回の動画ページが開きます。見終わったら左の□を押すと、今日の日付が視聴日として記録されます。□を外すと最後の視聴日が消えます。</p>
<button class="b p" id="imp">受講中の講座をすべて取り込む</button><button class="b" id="cp">バックアップをコピー</button><button class="b" id="rd">バックアップを読み込む</button>
<textarea id="bk" style="display:none;margin-top:8px" placeholder="バックアップ文字列を貼り付けて、もう一度「読み込む」を押す"></textarea>
<h3 style="font-size:15px;margin:18px 0 4px">取り込んだ講座</h3><div id="cl"></div>
<button class="b" id="rs">視聴記録をすべて消して最初から</button>
<p style="opacity:.7;font-size:13px">記録はこのブラウザの中だけに保存され、どこにも送信されません。別のブラウザや端末では、バックアップ文字列で移してください。非公式ツールです(コエテコカレッジ/GMOメディア株式会社とは関係ありません)。</p>
</div></footer></div><div class="toast" id="toast"></div>`;

  const $ = id => root.getElementById(id);
  let tt = null;
  function toast(s) { const t = $('toast'); if (!t) return; t.textContent = s; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3200); }

  let Q = '', OPEN = null;
  const hl = s => { s = esc(s); if (!Q) return s; const k = esc(Q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return s.replace(new RegExp(k, 'gi'), m => '<mark>' + m + '</mark>'); };

  function row(l) {
    const h = S.h[l.id] || [];
    return `<div class="l${S.d[l.id] ? ' done' : ''}${S.f[l.id] ? ' fav' : ''}${OPEN === l.id ? ' open' : ''}" data-id="${esc(l.id)}">
<button class="ck" aria-label="見終わった"><i></i></button>
<div class="bd" role="button" tabindex="0"><div class="nm">${hl(l.nm)}</div><div class="mt">${esc(l.sec)} ${l.m ? l.m + '分' : ''}${S.n[l.id] ? '<em class="mm">メモあり</em>' : ''}${h.length ? `<em class="dt">${md(h[h.length - 1])}視聴${h.length > 1 ? '・' + h.length + '回' : ''}</em>` : ''}</div></div>
<a class="pl" href="${esc(l.v)}" target="_blank" rel="noopener" aria-label="動画を開く">▶</a>
<button class="st" aria-label="お気に入り">★</button>
<div class="pn">${l.ds ? `<div class="ds">${hl(l.ds)}</div>` : ''}<div class="hist">視聴日：${h.length ? h.map(d => esc(d.replace(/-/g, '/'))).join('、') : 'まだ記録なし'}</div>
<textarea data-m="${esc(l.id)}" placeholder="メモ">${esc(S.n[l.id] || '')}</textarea></div></div>`;
  }

  function draw() {
    const L = lessons();
    // 進み具合
    $('prog').innerHTML = S.order.filter(id => S.courses[id]).map(cid => {
      const ls = L.filter(l => l.c === cid), d = ls.filter(l => S.d[l.id]).length, p = ls.length ? Math.round(d / ls.length * 100) : 0;
      return `<div class="pc"><div class="n">${esc(S.courses[cid].title)}</div><div class="v">${p}<small>% ${d}/${ls.length}</small></div><div class="bar"><i style="width:${p}%"></i></div></div>`;
    }).join('');
    const nx = L.find(l => !S.d[l.id]);
    const a = $('next');
    if (nx) { a.style.display = 'flex'; a.href = nx.v; a.querySelector('span').innerHTML = `<b>次に見る</b>${esc(nx.ch)} ${esc(nx.sec)} ${esc(nx.nm)}`; }
    else a.style.display = 'none';
    // 一覧
    if (!L.length) {
      $('cnt').textContent = '';
      $('list').innerHTML = `<div class="empty">まだ講座が取り込まれていません。<br>下の「受講中の講座をすべて取り込む」を押すか、<br>各講座の受講ページ(マイページ → 参加講座一覧 → 講座)でもう一度このブックマークを押してください。</div>`;
      drawCourses(); return;
    }
    const q = Q.toLowerCase();
    const vis = L.filter(l => !q || (l.ch + ' ' + l.nm + ' ' + l.ds + ' ' + (S.n[l.id] || '')).toLowerCase().includes(q));
    $('cnt').textContent = `${vis.length}件のレッスン・計${vis.reduce((s, l) => s + l.m, 0)}分`;
    $('list').innerHTML = S.order.filter(id => S.courses[id]).map(cid => {
      const ls = vis.filter(l => l.c === cid); if (!ls.length) return '';
      const groups = []; ls.forEach(l => { let g = groups.find(g => g.ch === l.ch); if (!g) groups.push(g = { ch: l.ch, ls: [] }); g.ls.push(l); });
      const d = ls.filter(l => S.d[l.id]).length, open = !!Q || !S.cc.includes(cid);
      return `<details class="crs${d === ls.length ? ' done' : ''}" data-c="${esc(cid)}"${open ? ' open' : ''}><summary><span class="t">${esc(S.courses[cid].title)}</span><span class="c">${d}/${ls.length}</span></summary>${groups.map(g => {
        const k = cid + '|' + g.ch, gd = g.ls.filter(l => S.d[l.id]).length;
        return `<details class="${gd === g.ls.length ? 'done' : ''}" data-k="${esc(k)}"${Q || S.ch.includes(k) ? ' open' : ''}><summary><span class="t">${hl(g.ch)}</span><span class="c">${gd}/${g.ls.length}</span></summary>${g.ls.map(row).join('')}</details>`;
      }).join('')}</details>`;
    }).join('');
    drawCourses();
  }

  function drawCourses() {
    $('cl').innerHTML = S.order.filter(id => S.courses[id]).map((cid, i) =>
      `<div class="cl"><span>${esc(S.courses[cid].title)}(${S.courses[cid].ls.length}回)</span><button class="b" data-up="${esc(cid)}" ${i ? '' : 'disabled'} aria-label="上へ">↑</button><button class="b" data-del="${esc(cid)}">外す</button></div>`).join('') || '<p style="opacity:.7">なし</p>';
  }

  /* ---------- 操作 ---------- */
  root.addEventListener('click', e => {
    const t = e.target;
    if (t.closest('#x')) { close(); return; }
    if (t.closest('#imp')) { importAll(); return; }
    const up = t.closest('[data-up]'); if (up) { const i = S.order.indexOf(up.dataset.up); if (i > 0) { S.order.splice(i, 1); S.order.splice(i - 1, 0, up.dataset.up); save(); draw(); } return; }
    const del = t.closest('[data-del]'); if (del) {
      if (del.dataset.arm) { delete S.courses[del.dataset.del]; S.order = S.order.filter(x => x !== del.dataset.del); save(); draw(); }
      else { del.dataset.arm = 1; del.textContent = 'もう一度押すと外す'; setTimeout(() => { if (del.isConnected) { delete del.dataset.arm; del.textContent = '外す'; } }, 4000); }
      return;
    }
    const r = t.closest('.l'); if (!r) return;
    const id = r.dataset.id, today = ymd(new Date());
    const rerow = () => { save(); const L = lessons(); const l = L.find(x => x.id === id); const tmp = document.createElement('div'); tmp.innerHTML = row(l); r.replaceWith(tmp.firstElementChild); drawProgOnly(); };
    if (t.closest('.ck')) {
      if (S.d[id]) { delete S.d[id]; const h = S.h[id] || []; h.pop(); if (h.length) S.h[id] = h; else delete S.h[id]; }
      else { S.d[id] = Date.now(); const h = S.h[id] || []; if (h[h.length - 1] !== today) h.push(today); S.h[id] = h; }
      rerow(); return;
    }
    if (t.closest('.st')) { S.f[id] ? delete S.f[id] : S.f[id] = 1; save(); r.classList.toggle('fav', !!S.f[id]); return; }
    if (t.closest('.bd')) { OPEN = OPEN === id ? null : id; root.querySelectorAll('.l.open').forEach(x => x !== r && x.classList.remove('open')); r.classList.toggle('open', OPEN === id); }
  });
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('bd')) e.target.click(); });
  function drawProgOnly() {
    // 進み具合と章・講座の件数だけ更新(開閉やスクロールは保つ)
    const L = lessons();
    root.querySelectorAll('details').forEach(det => {
      const ls = [...det.querySelectorAll('.l')], n = ls.filter(x => x.classList.contains('done')).length;
      const c = det.querySelector(':scope>summary .c'); if (c) c.textContent = n + '/' + ls.length;
      det.classList.toggle('done', ls.length > 0 && n === ls.length);
    });
    const keepQ = Q; Q = ''; // 上部の表示は検索に関係なく全体で数える
    const prog = $('prog'), a = $('next');
    prog.innerHTML = S.order.filter(id => S.courses[id]).map(cid => {
      const ls = L.filter(l => l.c === cid), d = ls.filter(l => S.d[l.id]).length, p = ls.length ? Math.round(d / ls.length * 100) : 0;
      return `<div class="pc"><div class="n">${esc(S.courses[cid].title)}</div><div class="v">${p}<small>% ${d}/${ls.length}</small></div><div class="bar"><i style="width:${p}%"></i></div></div>`;
    }).join('');
    const nx = L.find(l => !S.d[l.id]);
    if (nx) { a.style.display = 'flex'; a.href = nx.v; a.querySelector('span').innerHTML = `<b>次に見る</b>${esc(nx.ch)} ${esc(nx.sec)} ${esc(nx.nm)}`; } else a.style.display = 'none';
    Q = keepQ;
  }
  root.addEventListener('toggle', e => {
    const d = e.target; if (!d.tagName || d.tagName !== 'DETAILS' || Q) return;
    if (d.classList.contains('crs')) { const id = d.dataset.c; S.cc = S.cc.filter(x => x !== id); if (!d.open) S.cc.push(id); }
    else { const k = d.dataset.k; S.ch = S.ch.filter(x => x !== k); if (d.open) S.ch.push(k); }
    save();
  }, true);
  root.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'q') { Q = t.value.trim(); OPEN = null; draw(); return; }
    if (t.dataset && t.dataset.m) {
      const id = t.dataset.m; t.value.trim() ? S.n[id] = t.value : delete S.n[id]; save();
      const mt = t.closest('.l').querySelector('.mt'), em = mt.querySelector('.mm');
      if (!!em !== !!S.n[id]) { if (em) em.remove(); else { const x = document.createElement('em'); x.className = 'mm'; x.textContent = 'メモあり'; mt.insertBefore(x, mt.querySelector('em')); } }
    }
  });
  $('cp').addEventListener('click', async () => {
    const { courses, order, ...rec } = S; // 講座の中身は含めず、記録だけ
    const t = btoa(unescape(encodeURIComponent(JSON.stringify(rec))));
    try { await navigator.clipboard.writeText(t); toast('コピーしました。移したいブラウザで「読み込む」に貼り付けてください。'); }
    catch (e) { const b = $('bk'); b.style.display = 'block'; b.value = t; b.select(); toast('自動でコピーできませんでした。表示された文字列をコピーしてください。'); }
  });
  $('rd').addEventListener('click', () => {
    const b = $('bk');
    if (b.style.display !== 'block' || !b.value.trim()) { b.style.display = 'block'; b.value = ''; b.focus(); toast('貼り付けてから、もう一度「読み込む」を押してください。'); return; }
    try {
      const r = JSON.parse(decodeURIComponent(escape(atob(b.value.trim()))));
      if (!r || typeof r.d !== 'object') throw 0;
      ['d', 'h', 'n', 'f', 'cc', 'ch'].forEach(k => { if (r[k]) S[k] = r[k]; });
      save(); draw(); b.value = ''; b.style.display = 'none'; toast('読み込みました。');
    } catch (e) { toast('読み込めませんでした。文字列が途中で切れていないか確認してください。'); }
  });
  let rsArm = 0;
  $('rs').addEventListener('click', () => {
    const b = $('rs');
    if (!rsArm) { rsArm = 1; b.classList.add('arm'); b.textContent = 'チェックと視聴日を全部消します。もう一度押すと実行'; setTimeout(() => { rsArm = 0; b.classList.remove('arm'); b.textContent = '視聴記録をすべて消して最初から'; }, 5000); return; }
    rsArm = 0; S.d = {}; S.h = {}; save(); draw(); b.classList.remove('arm'); b.textContent = '視聴記録をすべて消して最初から'; toast('消しました。★とメモは残っています。');
  });

  /* ---------- 起動 ---------- */
  const here = parseClassroom(document, location.pathname);
  if (here) { const isNew = !S.courses[here.id]; addCourse(here); draw(); toast((isNew ? '取り込みました: ' : '更新しました: ') + here.title + '(' + here.ls.length + '回)'); }
  else draw();
})();
