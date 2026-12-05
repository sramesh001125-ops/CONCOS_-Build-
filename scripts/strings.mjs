// Lists the English wording the app can show: from the screens and from the server.
// Interpolated parts become {0}, {1}. Used to measure translation coverage and make the review sheet.
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : []));
export function strings(dirs) {
  const out = new Set();
  const add = (s) => { s = s.replace(/\s+/g, ' ').trim(); if (/[A-Za-z]{2}/.test(s) && !/^[a-z0-9_./#?=&:-]+$/.test(s) && !/^(https?:|application\/|Content-|Bearer|SELECT|CREATE|INSERT|DELETE|UPDATE )/.test(s)) out.add(s); };
  for (const file of dirs.flatMap(walk)) {
    if (/locales|i18n|translate\.ts|changelog|sample\.ts|practice\.ts|samples/.test(file)) continue;
    const src = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const visit = (n) => {
      if (ts.isImportDeclaration(n)) return;
      if (ts.isJsxAttribute(n) && /^(className|id|d|viewBox|type|name|key|href|src|role|style|fill|stroke|to|htmlFor|rel|target|autoComplete|inputMode)$/.test(n.name.getText())) return;
      if (ts.isJsxText(n)) add(n.text);
      else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) add(n.text);
      else if (ts.isTemplateExpression(n)) add(n.head.text + n.templateSpans.map((s, i) => `{${i}}${s.literal.text}`).join(''));
      ts.forEachChild(n, visit);
    };
    visit(src);
  }
  return [...out];
}

// `node scripts/strings.mjs` rewrites the list of fixed wording the server may send for translation.
if (process.argv[1]?.endsWith('strings.mjs')) {
  const keep = strings(['src', 'server', 'shared']).filter((s) => s.length < 400 && (/^[A-Z“(]/.test(s) || /[a-z] [a-z]/.test(s)) && !/[<>;=]|\$\{|\\|^[A-Z_]{3,}$|^[a-z]+[A-Z]/.test(s) && s.replace(/\{\d\}/g, '').replace(/[^A-Za-z]/g, '').length >= 2);
  fs.writeFileSync('shared/strings.json', JSON.stringify(keep.sort(), null, 0).replace(/","/g, '",\n"') + '\n');
  console.log(keep.length, 'strings');
}
