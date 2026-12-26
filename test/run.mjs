// テスト用の擬似受講ページでブックマークレットを動かして確認する
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
const html = fs.readFileSync('test/fixture.html', 'utf8');
const code = decodeURIComponent(fs.readFileSync('dist/bookmarklet.txt', 'utf8').slice('javascript:'.length));
const dom = new JSDOM(html, { url: 'https://college.coeteco.jp/mypage/classrooms/42', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window; let fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'NG  ') + m); if (!c) fail++; };
w.eval(code);
const host = w.document.getElementById('cnav-host'); ok(!!host, 'overlay opened');
const r = host.shadowRoot;
ok(r.querySelectorAll('details.crs').length === 1, 'one course section');
ok(r.querySelectorAll('.l').length === 5, '5 lessons (duplicate top link ignored)');
const chs = [...r.querySelectorAll('details:not(.crs) > summary .t')].map(e => e.textContent);
ok(JSON.stringify(chs) === JSON.stringify(['序章 始めに', '第１章 基礎', '第２章 応用', '終章']), 'chapters ' + JSON.stringify(chs));
ok(r.querySelector('.l .mt').textContent.includes('10分'), 'minutes parsed');
ok(r.querySelector('.l .ds').textContent.includes('テスト用の説明文 0'), 'description parsed');
r.querySelector('.l .ck').click();
ok(r.querySelector('.l').classList.contains('done'), 'check marks done');
ok(/\d+\/\d+視聴/.test(r.querySelector('.l .mt').textContent), 'date shown');
const st = JSON.parse(w.localStorage.getItem('cnav:v1')); ok(Object.keys(st.d).length === 1 && st.h['1000'].length === 1, 'saved to localStorage');
r.querySelectorAll('.l')[0].querySelector('.ck').click();
ok(!JSON.parse(w.localStorage.getItem('cnav:v1')).h['1000'], 'uncheck removes date');
const q = r.getElementById('q'); q.value = '説明文 3'; q.dispatchEvent(new w.Event('input', { bubbles: true }));
ok(r.querySelectorAll('.l').length === 1, 'search by description');
// 閉じて開き直すと記録が残る
w.eval(code); ok(!w.document.getElementById('cnav-host'), 'toggle closes');
w.eval(code); ok(w.document.getElementById('cnav-host').shadowRoot.querySelectorAll('.l').length === 5, 'reopen keeps course');
// コエテコ以外では動かない
const d2 = new JSDOM('<body></body>', { url: 'https://example.com/', runScripts: 'outside-only' }); let alerted = false; d2.window.alert = () => alerted = true; d2.window.eval(code); ok(alerted && !d2.window.document.getElementById('cnav-host'), 'refuses other sites');

/* ---------- ここから、記録の保存・消去に関わる機能 ---------- */
const BASE = 'https://college.coeteco.jp';
const wait = (ms = 20) => new Promise(res => setTimeout(res, ms)); // fetch や toggle イベントなど非同期の処理を待つ
// 新しいブラウザ(保存領域は空、または store の内容)でブックマークレットを押した状態を作る
function launch({ path = '/mypage', body = '<!DOCTYPE html><body></body>', store, setup } = {}) {
  const win = new JSDOM(body, { url: BASE + path, runScripts: 'outside-only', pretendToBeVisual: true }).window;
  if (store) win.localStorage.setItem('cnav:v1', JSON.stringify(store));
  if (setup) setup(win);
  win.eval(code);
  const p = {
    w: win,
    get r() { return win.document.getElementById('cnav-host').shadowRoot; },
    $: id => p.r.getElementById(id),
    row: id => p.r.querySelector(`.l[data-id="${id}"]`),
    crs: id => p.r.querySelector(`details[data-c="${id}"]`),
    ch: k => p.r.querySelector(`details[data-k="${k}"]`),
    st: () => JSON.parse(win.localStorage.getItem('cnav:v1')),
    toast: () => p.$('toast').textContent,
    type: (el, v) => { el.value = v; el.dispatchEvent(new win.Event('input', { bubbles: true })); },
    reopen: () => { win.eval(code); win.eval(code); },
  };
  return p;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const openClassroom = opt => launch({ path: '/mypage/classrooms/42', body: html, ...opt });
const html2 = html.replaceAll('/classrooms/42/', '/classrooms/43/').replace(/video_section\/10/g, 'video_section/20').replace('テスト講座', 'テスト講座2');

// 受講中の講座をすべて取り込む
{
  const pages = {
    '/mypage/classrooms': `<a href="/mypage/classrooms/42">A</a><a href="/mypage/classrooms/42">A(重複)</a><a href="${BASE}/mypage/classrooms/43/">B</a>
      <a href="/mypage/classrooms/44">レッスンなし</a><a href="/mypage/classrooms/42/video_section/1000">動画</a><a href="https://example.com/mypage/classrooms/99">他サイト</a>`,
    '/mypage/classrooms/42': html, '/mypage/classrooms/43': html2, '/mypage/classrooms/44': '<h3>空の講座</h3>',
  };
  const asked = [];
  const p = launch({ setup: win => { win.fetch = async u => { asked.push(u); return { text: async () => pages[u] }; }; } });
  ok(!!p.r.querySelector('.empty'), 'import: starts empty outside a classroom page');
  p.$('imp').click(); await wait();
  ok(same(asked, Object.keys(pages)), 'import: fetches the list and each course once, nothing else');
  ok(same(p.st().order, ['42', '43']) && p.r.querySelectorAll('details.crs').length === 2, 'import: two courses added, course without lessons skipped');
  ok(p.r.querySelectorAll('.l').length === 10, 'import: lessons of both courses listed');
  ok(p.toast().startsWith('2講座'), 'import: reports the number of courses');
  p.row('1001').querySelector('.ck').click();
  p.$('imp').click(); await wait();
  ok(p.st().order.length === 2 && !!p.st().d['1001'] && p.row('1001').classList.contains('done'), 'import: importing again keeps records and adds no duplicates');
  const before = p.st();
  p.w.fetch = async () => { throw new Error('offline'); };
  p.$('imp').click(); await wait();
  ok(same(p.st(), before) && p.toast().includes('失敗'), 'import: failure is reported and keeps saved data');
}

// 記録の入った状態。1000 は2回視聴、1001 は1回視聴+★+日本語メモ
const rec = { d: { 1000: 1, 1001: 2 }, h: { 1000: ['2026-01-02', '2026-03-04'], 1001: ['2026-01-05'] }, n: { 1001: 'メモ「あ」😀' }, f: { 1001: 1 }, cc: ['42'], ch: ['42|第１章 基礎'] };
const KEYS = Object.keys(rec);
const pick = s => Object.fromEntries(KEYS.map(k => [k, s[k]]));

// バックアップ
{
  let text = '';
  const a = openClassroom({ store: rec, setup: win => Object.defineProperty(win.navigator, 'clipboard', { value: { writeText: async t => { text = t; } } }) });
  a.$('cp').click(); await wait();
  const data = JSON.parse(Buffer.from(text, 'base64').toString('utf8'));
  ok(same(Object.keys(data).sort(), [...KEYS].sort()), 'backup: contains records only, no course data');
  const plain = JSON.stringify(data);
  ok(!plain.includes('テスト講座') && !plain.includes('サンプル') && !plain.includes('説明文'), 'backup: no titles or descriptions');

  const c = openClassroom({ store: rec }); // クリップボードが使えないとき
  c.$('cp').click(); await wait();
  ok(c.$('bk').style.display === 'block' && c.$('bk').value === text, 'backup: shown in the text box when the clipboard is unavailable');

  const b = openClassroom(); // 別の端末
  b.$('rd').click();
  ok(b.$('bk').style.display === 'block' && same(b.st().d, {}), 'restore: first press only opens the text box');
  b.$('bk').value = '\n' + text + ' '; b.$('rd').click();
  ok(same(pick(b.st()), rec), 'restore: every record comes back');
  ok(b.st().courses['42'].ls.length === 5, 'restore: imported courses stay');
  ok(b.row('1000').classList.contains('done') && b.row('1000').querySelector('.mt').textContent.includes('3/4視聴・2回'), 'restore: list shows restored dates');
  ok(b.row('1001').classList.contains('fav') && b.row('1001').querySelector('textarea').value === rec.n[1001], 'restore: star and memo shown');
  ok(b.$('bk').style.display === 'none', 'restore: text box closes');
  for (const [name, bad] of [['cut off', text.slice(0, 41)], ['unrelated', 'これは違う文字列'], ['without records', Buffer.from('{}').toString('base64')]]) {
    const before = b.st();
    b.$('rd').click(); b.$('bk').value = bad; b.$('rd').click();
    ok(same(b.st(), before) && b.toast().includes('読み込めませんでした'), `restore: ${name} text is refused and records stay`);
    b.$('bk').style.display = 'none';
  }
}

// 視聴記録をすべて消して最初から
{
  const timers = [];
  const p = openClassroom({ store: rec, setup: win => { win.setTimeout = (f, ms) => timers.push({ f, ms }); } });
  const label = p.$('rs').textContent;
  p.$('rs').click();
  ok(same(pick(p.st()), rec) && p.$('rs').classList.contains('arm'), 'reset: first press only asks for confirmation');
  timers.find(t => t.ms === 5000).f(); // 5秒たった
  ok(!p.$('rs').classList.contains('arm') && p.$('rs').textContent === label, 'reset: confirmation expires');
  p.$('rs').click();
  ok(same(pick(p.st()), rec), 'reset: press after expiry asks again');
  p.$('rs').click();
  ok(same(p.st().d, {}) && same(p.st().h, {}), 'reset: second press clears checks and dates');
  ok(same(p.st().n, rec.n) && same(p.st().f, rec.f), 'reset: stars and memos stay');
  ok(p.st().courses['42'].ls.length === 5 && !p.r.querySelector('.l.done') && p.row('1001').classList.contains('fav'), 'reset: courses stay and list is redrawn');
}

// 開閉状態の記憶
{
  const K1 = '42|第１章 基礎', K2 = '42|第２章 応用';
  const p = openClassroom(); await wait();
  ok(p.crs('42').open && !p.ch(K1).open, 'open state: course open and chapters closed at first');
  p.ch(K1).open = true; await wait();
  p.reopen(); await wait();
  ok(p.ch(K1).open && !p.ch(K2).open, 'open state: opened chapter is remembered');
  p.crs('42').open = false; await wait();
  p.reopen(); await wait();
  ok(!p.crs('42').open && p.ch(K1).open, 'open state: closed course is remembered');
  const before = p.st();
  p.type(p.$('q'), 'サンプル'); await wait();
  ok([...p.r.querySelectorAll('details')].every(d => d.open), 'open state: everything is open while searching');
  p.ch(K1).open = false; await wait();
  ok(same(p.st(), before), 'open state: changes while searching are not saved');
  p.type(p.$('q'), ''); await wait();
  ok(!p.crs('42').open && p.ch(K1).open && !p.ch(K2).open, 'open state: returns after the search is cleared');
  p.crs('42').open = true; p.ch(K1).open = false; await wait();
  p.reopen(); await wait();
  ok(p.crs('42').open && !p.ch(K1).open, 'open state: going back is remembered too');
}

// 閉じると元のページのスクロール設定が戻る
{
  const ways = {
    'second press': p => p.w.eval(code),
    'close button': p => p.$('x').click(),
    'Esc': p => p.w.document.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape' })),
  };
  for (const [name, closeBy] of Object.entries(ways)) {
    const p = openClassroom({ setup: win => { win.document.documentElement.style.overflow = 'auto'; } });
    const css = p.w.document.documentElement.style;
    const locked = css.overflow === 'hidden';
    closeBy(p);
    const first = !p.w.document.getElementById('cnav-host') && css.overflow === 'auto';
    p.w.eval(code); closeBy(p);
    ok(locked && first && !p.w.document.getElementById('cnav-host') && css.overflow === 'auto', `close: ${name} restores page scrolling, also after reopening`);
  }
}

process.exit(fail ? 1 : 0);
