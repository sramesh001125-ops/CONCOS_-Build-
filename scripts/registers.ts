// `npx tsx scripts/registers.ts` writes docs/registers.md from the app's own module and agent lists.
import fs from 'node:fs';
import { MODULES, AGENTS, DIVISIONS, ROLES } from '../shared/catalog.ts';
import { REGISTERS } from '../shared/registers.ts';
const table = (head: string[], rows: (string | number)[][]) => `| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|\n${rows.map((r) => `| ${r.join(' | ')} |`).join('\n')}\n`;
fs.writeFileSync('docs/registers.md', `# Module and agent registers (version 4.1)

## Divisions
${table(['Division', 'About'], DIVISIONS.map((d) => [d.name, d.about]))}
## Modules
The status here is the module's own label. For detail see requirements-matrix.md.

${table(['No', 'Module', 'Group', 'Status'], MODULES.map((m: any) => [m.id, m.name, m.phase, m.status]))}
## Agents
Agents are fixed rules over recorded data. They propose; a person approves.

${table(['No', 'Agent', 'Team', 'Status'], AGENTS.map((a: any) => [a.id, a.name, a.team, a.status]))}
## Record registers
${table(['Register', 'Who may add', 'States'], REGISTERS.map((r) => [r.title, r.write.join(', '), [r.start, ...new Set(r.steps.map((s) => s.to))].join(' → ')]))}
## Roles
${ROLES.join(', ')}
`);
