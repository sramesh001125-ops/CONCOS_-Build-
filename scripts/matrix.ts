// `npx tsx scripts/matrix.ts` writes docs/requirements-matrix.md from the capability register.
import fs from 'node:fs';
import { CAPABILITIES, DISCLOSURES, STATES } from '../shared/capabilities.ts';
const count = Object.entries(STATES).map(([k, v]) => `| ${v} | ${CAPABILITIES.filter((c) => c.state === k).length} |`).join('\n');
const sections = [...new Set(CAPABILITIES.map((c) => c.section))].map((s) => `## ${s}\n\n| Capability | Status | Note |\n|---|---|---|\n${CAPABILITIES.filter((c) => c.section === s).map((c) => `| ${c.name} | ${STATES[c.state]} | ${c.note} |`).join('\n')}`).join('\n\n');
fs.writeFileSync('docs/requirements-matrix.md', `# Requirement-by-requirement matrix (version 4.1)\n\nSection numbers follow the v4.0 master prompt. "Tested" means automated tests of the server behaviour; it does not mean users have tried it.\n\n| Status | Count |\n|---|---|\n${count}\n\n## Please know\n\n${DISCLOSURES.map((d) => `- ${d}`).join('\n')}\n\n${sections}\n`);
console.log(CAPABILITIES.length, 'capabilities');
