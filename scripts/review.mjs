// `node scripts/review.mjs` writes docs/translation-review.csv for native-speaker reviewers.
import fs from 'node:fs';
const read = (c) => new Map(fs.readFileSync(`src/locales/${c}.txt`, 'utf8').trim().split('\n').map((l) => [l.slice(0, l.indexOf('|')), l.slice(l.indexOf('|') + 1)]));
const codes = ['en', 'hi', 'te', 'ta', 'ml', 'kn', 'mr', 'bn', 'gu', 'pa', 'or', 'ur'];
const all = codes.map(read), cell = (s) => `"${(s ?? '').replace(/"/g, '""')}"`;
const rows = [...all[0].keys()].map((id) => [id, ...all.map((m) => cell(m.get(id))), '""'].join(','));
fs.writeFileSync('docs/translation-review.csv', '﻿' + ['id', ...codes, 'reviewer note'].join(',') + '\n' + rows.join('\n') + '\n');
console.log(rows.length, 'entries');
