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
process.exit(fail ? 1 : 0);
