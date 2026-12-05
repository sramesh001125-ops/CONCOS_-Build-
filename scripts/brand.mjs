// Writes the logo files from one set of shapes. Run: node scripts/brand.mjs
import { writeFileSync } from 'node:fs';
const NAVY = '#192E4C', STEEL = '#385F91', GOLD = '#E8BD72';
const mark = (bg, line) => `<rect width="48" height="48" rx="11" fill="${bg}"/><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M9 22 24 9.5 39 22M13 20v18h22V20" stroke="${line}" stroke-width="2.6"/><path d="M24 20.5 18.5 31h11z" stroke="${GOLD}" stroke-width="1.7"/></g><g fill="${GOLD}"><circle cx="24" cy="20.5" r="2.9"/><circle cx="18.5" cy="31" r="2.9"/><circle cx="29.5" cy="31" r="2.9"/></g>`;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="BuildCOSE">${body}</svg>\n`;
const word = (a, b, sub) => `<g font-family="Inter, Arial, sans-serif"><text x="60" y="29" font-size="26" font-weight="800" fill="${a}">Build<tspan fill="${b}">COSE</tspan></text><text x="60" y="43" font-size="9.5" fill="${sub}">Intelligent construction ecosystem</text></g>`;
const out = {
  'logo-horizontal-light.svg': svg(240, 48, mark(NAVY, '#fff') + word(NAVY, STEEL, '#5a6b84')),
  'logo-horizontal-dark.svg': svg(240, 48, mark('#fff', NAVY) + word('#fff', GOLD, '#c3d0e4')),
  'logo-compact-light.svg': svg(48, 48, mark(NAVY, '#fff')),
  'logo-compact-dark.svg': svg(48, 48, mark('#fff', NAVY)),
  'app-icon.svg': svg(48, 48, mark(NAVY, '#fff')),
  'splash.svg': svg(240, 200, `<rect width="240" height="200" fill="${NAVY}"/><g transform="translate(96 40)">${mark('#233c61', '#fff')}</g><g font-family="Inter, Arial, sans-serif" text-anchor="middle"><text x="120" y="128" font-size="26" font-weight="800" fill="#fff">BuildCOSE</text><text x="120" y="148" font-size="9.5" fill="#c3d0e4">From Tender to Handover. From Site to Balance Sheet.</text><text x="120" y="182" font-size="8.5" fill="${GOLD}">A RaMYOS initiative</text></g>`),
};
for (const [name, body] of Object.entries(out)) writeFileSync(`public/brand/${name}`, body);
writeFileSync('public/favicon.svg', out['app-icon.svg']);
