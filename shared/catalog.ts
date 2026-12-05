export type Status = 'Working' | 'Preview' | 'Planned';
export const PHASES = ['Tender', 'Plan', 'Procure', 'Build', 'Bill', 'Handover', 'Employ'] as const;
const m = (id: number, name: string, phase: (typeof PHASES)[number], status: Status, view?: string) => ({ id, name, phase, status, view });
export const MODULES = [
  m(1,'Organisation and roles','Plan','Working','team'), m(2,'Leads and clients','Tender','Working','lead'), m(3,'Tender and estimation','Tender','Working','tender'),
  m(4,'Projects','Plan','Working','projects'), m(5,'BOQ and rate analysis','Tender','Working','boq'), m(6,'Planning and schedule','Plan','Working','schedule'),
  m(7,'Drawings and documents','Plan','Working','drawings'), m(8,'Submittals and RFIs','Plan','Working','rfis'), m(9,'Workforce register','Build','Working','workers'),
  m(10,'Attendance','Build','Working','attendance'), m(11,'Wages','Bill','Working','wages'), m(12,'Labour exchange','Employ','Working','rozgar'),
  m(13,'Subcontractors and work orders','Procure','Working','subcontracts'), m(14,'Procurement','Procure','Working','procure'), m(15,'Vendors','Procure','Working','procure'),
  m(16,'Inventory and stores','Procure','Working','stores'), m(17,'Equipment and fuel','Build','Working','equipment'), m(18,'Daily progress report','Build','Working','dpr'),
  m(19,'Quality and snags','Build','Working','quality'), m(20,'Safety and heat','Build','Working','safety'), m(21,'Measurement and RA billing','Bill','Working','finance'),
  m(22,'Change orders and claims','Bill','Working','changes'), m(23,'Client view and handover','Handover','Preview','handover'), m(24,'Accounting ledger','Bill','Working','accounts'),
  m(25,'Budget and cash flow','Bill','Working','cashplan'), m(26,'Tax exports','Bill','Preview','reports'), m(27,'Compliance register','Handover','Working','compliance'),
  m(28,'Financial statements and profitability','Bill','Working','accounts'), m(29,'Reports','Handover','Working','reports'), m(30,'Admin and audit','Handover','Working','audit'),
];
const a = (id: number, name: string, team: 'Managing'|'Engineering'|'Operations'|'Finance'|'Audit', status: Status) => ({ id, name, team, status });
export const AGENTS = [
  a(1,'Managing agent','Managing','Working'), a(2,'BOQ checker','Engineering','Working'), a(3,'Estimation','Engineering','Working'), a(4,'Schedule risk','Engineering','Working'),
  a(5,'Documents and drawings','Engineering','Working'), a(6,'Submittal and RFI','Engineering','Working'), a(7,'Attendance checker','Operations','Working'),
  a(8,'Wage checker','Finance','Working'), a(9,'Labour matching','Operations','Working'), a(10,'Voice and language helper','Operations','Preview'),
  a(11,'Procurement planner','Operations','Working'), a(12,'Bid levelling','Operations','Working'), a(13,'Vendor pre-qualification','Operations','Working'),
  a(14,'Delivery and stock','Operations','Working'), a(15,'Equipment','Operations','Working'), a(16,'Daily report','Operations','Working'), a(17,'Quality','Engineering','Working'),
  a(18,'Safety','Operations','Working'), a(19,'Billing','Finance','Working'), a(20,'Cost and cash flow','Finance','Working'), a(21,'Compliance','Audit','Working'),
  a(22,'Independent auditor','Audit','Working'),
  a(23,'Labour demand planner','Operations','Working'), a(24,'Booking follow-up','Operations','Working'), a(25,'Fair work','Audit','Working'),
];
const t = (name: string, sections: string[]) => ({ name, sections });
export const TEMPLATES = [
  t('Residential',['Earthwork','Foundation','RCC structure','Brickwork','Plastering','Electrical','Plumbing','Flooring','Painting']),
  t('Interior and renovation',['Dismantling','Civil repairs','Waterproofing','Electrical','Plumbing','Carpentry','Flooring','Painting']),
  t('Commercial',['Structure','Facade','MEP','Fire safety','Interiors']),
  t('Infrastructure',['Survey','Earthwork','Subgrade','Pavement','Structures','Drainage']),
  t('Industrial',['Foundations','Steel structure','Cladding','Industrial floor','Utilities']),
  t('Public works',['Preliminaries','Civil works','Quality tests','Statutory items']),
  t('MEP contracting',['Electrical','Plumbing','HVAC','Fire fighting','Testing']),
  t('Water and utilities',['Trenching','Pipe laying','Chambers','Testing','Restoration']),
];
export const SKILLS = ['Helper','Mason','Bar bender','Carpenter','Painter','Plumber','Electrician','Tile layer','Welder','Waterproofing','Site supervisor','Site engineer',
  'Mastri','Shuttering carpenter','Steel fixer','Fabricator','Roof worker','Equipment operator','Driver','Surveyor','Safety officer','Maintenance technician','Other'];
export { WORK_TYPES as JOB_TYPES } from './exchange.ts';
// The four divisions of the product, each made of work groups.
export const DIVISIONS = [
  { id: 'cos', name: 'Construction Operating System', about: 'Tendering, planning, site work, quality, safety and handover.', groups: ['plan', 'site', 'handover', 'admin'] },
  { id: 'work', name: 'Employment and Workforce Exchange', about: 'Workers, mastris, teams and employers find each other.', groups: ['labour'] },
  { id: 'supply', name: 'Supply Chain, Procurement and Stores', about: 'Vendors, orders, materials, stock and work orders.', groups: ['buy'] },
  { id: 'accounts', name: 'Accounts, Cost Management and Cash Flow', about: 'Income, expenses, budgets, cash flow, profit and statements.', groups: ['money'] },
];
export const ROLES = ['owner','manager','engineer','supervisor','storekeeper','accountant','auditor','worker','mastri','hirer','supplier','client','consultant'] as const;
export type Role = (typeof ROLES)[number];

// Every module and agent belongs to exactly one group.
export const GROUPS = [
  { id: 'ai', icon: '🤖', name: 'Agentic AI', about: 'Give a job in plain words and watch the agents work', modules: [] as number[], agents: [1] },
  { id: 'plan', icon: '📐', name: 'Tender and planning', about: 'Projects, quantities, drawings and schedule', modules: [2, 3, 4, 5, 6, 7, 8], agents: [2, 3, 4, 5, 6] },
  { id: 'site', icon: '👷', name: 'Site and workers', about: 'Workers, attendance, daily report, quality and safety', modules: [9, 10, 17, 18, 19, 20], agents: [7, 10, 15, 16, 17, 18] },
  { id: 'labour', icon: '🤝', name: 'Employment and workforce exchange', about: 'Find work or find workers', modules: [12], agents: [9, 23, 24, 25] },
  { id: 'buy', icon: '🧱', name: 'Supply chain, procurement and stores', about: 'Materials, vendors and subcontractors', modules: [13, 14, 15, 16], agents: [11, 12, 13, 14] },
  { id: 'money', icon: '💰', name: 'Accounts, cost and cash flow', about: 'Wages, bills, books, budget and profit', modules: [11, 21, 22, 24, 25, 26, 28], agents: [8, 19, 20] },
  { id: 'handover', icon: '🔑', name: 'Handover and compliance', about: 'Client, legal records and reports', modules: [23, 27, 29], agents: [21] },
  { id: 'admin', icon: '🛡️', name: 'Management and audit', about: 'Team, access and independent checks', modules: [1, 30], agents: [22] },
];
