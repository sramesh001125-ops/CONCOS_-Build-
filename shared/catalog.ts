export type Status = 'Working' | 'Preview' | 'Planned';
export const PHASES = ['Tender', 'Plan', 'Procure', 'Build', 'Bill', 'Handover', 'Employ'] as const;
const m = (id: number, name: string, phase: (typeof PHASES)[number], status: Status, view?: string) => ({ id, name, phase, status, view });
export const MODULES = [
  m(1,'Organisation and roles','Plan','Working','team'), m(2,'Leads and clients','Tender','Planned'), m(3,'Tender and estimation','Tender','Planned'),
  m(4,'Projects','Plan','Working','projects'), m(5,'BOQ and rate analysis','Tender','Working','boq'), m(6,'Planning and schedule','Plan','Planned'),
  m(7,'Drawings and documents','Plan','Planned'), m(8,'Submittals and RFIs','Plan','Planned'), m(9,'Workforce register','Build','Working','workers'),
  m(10,'Attendance','Build','Working','attendance'), m(11,'Wages','Bill','Working','wages'), m(12,'Labour exchange','Employ','Working','rozgar'),
  m(13,'Subcontractors and work orders','Procure','Planned'), m(14,'Procurement','Procure','Preview','procure'), m(15,'Vendors','Procure','Preview','procure'),
  m(16,'Inventory and stores','Procure','Preview','procure'), m(17,'Equipment and fuel','Build','Planned'), m(18,'Daily progress report','Build','Preview','dpr'),
  m(19,'Quality and snags','Build','Planned'), m(20,'Safety and heat','Build','Planned'), m(21,'Measurement and RA billing','Bill','Preview','finance'),
  m(22,'Change orders and claims','Bill','Planned'), m(23,'Client view and handover','Handover','Planned'), m(24,'Accounting ledger','Bill','Preview','finance'),
  m(25,'Budget and cash flow','Bill','Planned'), m(26,'Tax exports','Bill','Planned'), m(27,'Compliance register','Handover','Planned'),
  m(28,'Lender (bankability) view','Handover','Planned'), m(29,'Reports','Handover','Planned'), m(30,'Admin and audit','Handover','Working','audit'),
];
const a = (id: number, name: string, team: 'Managing'|'Engineering'|'Operations'|'Finance'|'Audit', status: Status) => ({ id, name, team, status });
export const AGENTS = [
  a(1,'Managing agent','Managing','Working'), a(2,'BOQ checker','Engineering','Working'), a(3,'Estimation','Engineering','Planned'), a(4,'Schedule risk','Engineering','Planned'),
  a(5,'Documents and drawings','Engineering','Planned'), a(6,'Submittal and RFI','Engineering','Planned'), a(7,'Attendance checker','Operations','Working'),
  a(8,'Wage checker','Finance','Working'), a(9,'Labour matching','Operations','Working'), a(10,'Voice and language helper','Operations','Preview'),
  a(11,'Procurement planner','Operations','Preview'), a(12,'Bid levelling','Operations','Working'), a(13,'Vendor pre-qualification','Operations','Preview'),
  a(14,'Delivery and stock','Operations','Planned'), a(15,'Equipment','Operations','Planned'), a(16,'Daily report','Operations','Planned'), a(17,'Quality','Engineering','Planned'),
  a(18,'Safety','Operations','Planned'), a(19,'Billing','Finance','Planned'), a(20,'Cost and cash flow','Finance','Planned'), a(21,'Compliance','Audit','Planned'),
  a(22,'Independent auditor','Audit','Working'),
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
export const SKILLS = ['Helper','Mason','Bar bender','Carpenter','Painter','Plumber','Electrician','Tile layer','Welder','Waterproofing'];
export const ROLES = ['owner','manager','engineer','supervisor','storekeeper','accountant','auditor','worker','mastri','hirer'] as const;
export type Role = (typeof ROLES)[number];

// Every module and agent belongs to exactly one group.
export const GROUPS = [
  { id: 'plan', icon: '📐', name: 'Tender and planning', about: 'Projects, quantities, drawings and schedule', modules: [2, 3, 4, 5, 6, 7, 8], agents: [2, 3, 4, 5, 6] },
  { id: 'site', icon: '👷', name: 'Site and workers', about: 'Workers, attendance, daily report, quality and safety', modules: [9, 10, 17, 18, 19, 20], agents: [7, 10, 15, 16, 17, 18] },
  { id: 'labour', icon: '🤝', name: 'Labour work', about: 'Find work or find workers', modules: [12], agents: [9] },
  { id: 'buy', icon: '🧱', name: 'Buying and stores', about: 'Materials, vendors and subcontractors', modules: [13, 14, 15, 16], agents: [11, 12, 13, 14] },
  { id: 'money', icon: '💰', name: 'Money and billing', about: 'Wages, bills and accounts', modules: [11, 21, 22, 24, 25, 26], agents: [8, 19, 20] },
  { id: 'handover', icon: '🔑', name: 'Handover and compliance', about: 'Client, legal records, lender view and reports', modules: [23, 27, 28, 29], agents: [21] },
  { id: 'admin', icon: '🛡️', name: 'Management and audit', about: 'Team, access and independent checks', modules: [1, 30], agents: [1, 22] },
];
