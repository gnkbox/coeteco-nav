// src/coeteco-nav.js を圧縮して、ブックマークレットと設置ページ(docs/index.html)を作る
import { minify } from 'terser';
import fs from 'node:fs';
const src = fs.readFileSync('src/coeteco-nav.js', 'utf8');
const { code } = await minify(src, { compress: true, mangle: true, format: { comments: false } });
const bm = 'javascript:' + encodeURIComponent(code);
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/bookmarklet.txt', bm);
const tpl = fs.readFileSync('docs/template.html', 'utf8');
const escAttr = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
fs.writeFileSync('docs/index.html', tpl.replace('__BOOKMARKLET_HREF__', escAttr(bm)).replace('__BOOKMARKLET_TEXT__', bm.replace(/&/g, '&amp;').replace(/</g, '&lt;')).replace('__SIZE__', String(Math.round(bm.length / 1024))));
console.log('bookmarklet', bm.length, 'chars');
