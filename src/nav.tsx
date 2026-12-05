import { Projects, Boq, Workers, Attendance, Wages, Dpr, Team, Audit } from './construction.tsx';
import { Procure, Finance, ProcurePlan } from './operations.tsx';
import { Command, AgentMap, ProcureDocs } from './agents.tsx';
import { RegisterScreen, Reports } from './registers.tsx';
import { REGISTERS, READERS } from '../shared/registers.ts';
import { Stores } from './stores.tsx';
import { ApprovalCentre } from './notify.tsx';
import { Backup } from './backup.tsx';
import { Accounts } from './accounts.tsx';
import { WagePayments, MyPayments } from './payments.tsx';
import { Addas } from './addas.tsx';
import { Limits } from './limits.tsx';
import { Measure } from './measure.tsx';
import { Security } from './security.tsx';
import { SupplierDesk, Suppliers, Portal, Access } from './portal.tsx';
import { PostWork, Bookings, Messages, Assist } from './rozgar.tsx';
import { FindWork, FindWorkers, MyProfile, Earnings, Mastri, Recruit } from './exchange.tsx';

const staff = ['owner', 'manager', 'engineer', 'supervisor', 'storekeeper', 'accountant', 'auditor'];
const hire = ['owner', 'manager', 'supervisor', 'hirer', 'mastri'];

export interface View { id: string; group: string; icon: string; label: string; help: string; roles: string[]; el: React.ReactNode }
const v = (id: string, group: string, icon: string, label: string, help: string, roles: string[], el: React.ReactNode): View => ({ id, group, icon, label, help, roles, el });

const registers = REGISTERS.map((r) => v(r.view, r.group, r.icon, r.title, r.help, READERS(r), <RegisterScreen keyName={r.key} />));
const anyone = [...new Set([...staff, ...hire, 'worker'])];

const BASE: View[] = [
  v('command', 'ai', '', 'Agent command centre', 'Say what you want. The agents plan, check and propose. You approve.', staff, <Command />),
  v('approvals', 'ai', '', 'Approvals and notices', 'Everything waiting for a person, in one place.', [...new Set([...staff, ...hire, 'worker'])], <ApprovalCentre />),
  v('agentmap', 'ai', '', 'Agent map', 'Every agent, what it does and how a job flows.', anyone, <AgentMap />),
  v('supplierdesk', 'buy', '', 'Supplier desk', 'Your catalogue, enquiries, quotations and orders.', ['supplier'], <SupplierDesk />),
  v('suppliers', 'buy', '', 'Supplier directory', 'Registered suppliers. Send an enquiry.', ['owner', 'manager', 'engineer', 'storekeeper'], <Suppliers />),
  v('portal', 'plan', '', 'Shared projects', 'Projects a company has shared with you.', ['client', 'consultant'], <Portal />),
  v('access', 'admin', '', 'Client and consultant access', 'Share one project, without costs or wages.', ['owner', 'manager'], <Access />),
  v('measure', 'site', '', 'Measurement Book', 'Measured quantities against the BOQ, checked and approved.', ['owner', 'manager', 'engineer', 'supervisor', 'accountant', 'auditor'], <Measure />),
  v('procureplan', 'buy', '', 'Procurement intelligence', 'Need, stock, quotations, checks and your approval for one project.', ['owner', 'manager', 'engineer'], <ProcurePlan />),
  v('docs', 'ai', '', 'Bid documents', 'Four specialists read bid files and cite file and line.', ['owner', 'manager', 'engineer'], <ProcureDocs />),
  v('labourai', 'labour', '', 'Labour assistant', 'Say what work or workers you need. Approve what the agents propose.', [...hire, 'worker'], <Command />),
  v('projects', 'plan', '', 'Projects', 'See your projects. Tap "New project" to add one.', staff, <Projects />),
  v('boq', 'plan', '', 'BOQ', 'List of work items with quantity and rate. Choose the project first.', staff, <Boq />),
  v('workers', 'site', '', 'Workers', 'People who work on your sites and their daily rate.', staff, <Workers />),
  v('attendance', 'site', '', 'Attendance', 'Choose project and date. Mark each worker, then tap Save.', ['owner', 'manager', 'supervisor', 'engineer', 'auditor'], <Attendance />),
  v('dpr', 'site', '', 'Daily report', 'Type or speak what happened today, then tap Save.', ['owner', 'manager', 'engineer', 'supervisor'], <Dpr />),
  v('recruit', 'labour', '', 'Find and recruit workforce', 'Requirements, applications, shortages and AI planning.', hire, <Recruit />),
  v('mastri', 'labour', '', 'Mastri workspace', 'Your team, quotations, bookings and earnings.', ['mastri'], <Mastri />),
  v('myprofile', 'labour', '', 'My work profile', 'Skills, locations, wage, availability and consent.', ['worker', 'mastri'], <MyProfile />),
  v('earnings', 'labour', '', 'Earnings and work history', 'Attendance, wages recorded and money still due.', ['worker', 'mastri'], <Earnings />),
  v('rozgar', 'labour', '', 'Find work', 'Search open jobs, save them and apply.', ['worker', 'mastri'], <FindWork />),
  v('post', 'labour', '', 'Post work', 'Describe the work you need done and tap Post work.', hire, <PostWork />),
  v('addas', 'labour', '', 'Labour Addas', 'Gathering places, who is available there and work nearby.', ['owner', 'manager', 'supervisor', 'hirer', 'mastri', 'worker'], <Addas />),
  v('search', 'labour', '', 'Find workers', 'Search registered workers, shortlist and send a work offer.', hire, <FindWorkers />),
  v('bookings', 'labour', '', 'My bookings', 'Accept, start, complete and pay for work here.', [...hire, 'worker'], <Bookings />),
  v('limits', 'admin', '', 'Capabilities and limitations', 'What works, what is partial and what is not built.', [...anyone, 'supplier', 'client', 'consultant'], <Limits />),
  v('security', 'admin', '', 'Security', 'Change your PIN and save a recovery code.', [...anyone, 'supplier', 'client', 'consultant'], <Security />),
  v('messages', 'labour', '', 'Messages', 'Notifications and the SMS simulator.', [...new Set([...hire, 'worker', ...staff])], <Messages />),
  v('assist', 'labour', '', 'Help register', 'Register a worker who has no smartphone.', hire, <Assist />),
  v('procure', 'buy', '', 'Procurement', 'Vendor checks and bid comparison.', ['owner', 'manager', 'engineer', 'storekeeper', 'accountant'], <Procure />),
  v('stores', 'buy', '', 'Stores', 'Indent, receive, use and confirm material. Choose the project first.', staff, <Stores />),
  v('wages', 'money', '', 'Wages', 'Approve attendance, then see what is due to each worker.', ['owner', 'manager', 'accountant', 'auditor', 'supervisor'], <Wages />),
  v('payments', 'money', '', 'Wage payments', 'UPI and bank records, batches and the worker’s acknowledgement.', ['owner', 'manager', 'accountant', 'auditor'], <WagePayments />),
  v('mypay', 'labour', '', 'Payments to me', 'Say how you want to be paid and confirm what you received.', ['worker', 'mastri'], <MyPayments />),
  v('accounts', 'money', '', 'Accounts and cash flow', 'Books, receivables, payables, budget, profit and statements.', ['owner', 'manager', 'accountant', 'auditor'], <Accounts />),
  v('finance', 'money', '', 'Finance', 'Payment milestones, running bills and ledger.', ['owner', 'accountant', 'auditor'], <Finance />),
  v('reports', 'handover', '', 'Reports', 'Site, budget, cash flow, client view and tax export.', staff, <Reports />),
  v('backup', 'admin', '', 'Backup', 'Copies of your data, and restore.', ['owner'], <Backup />),
  v('team', 'admin', '', 'Team', 'Add your staff and choose their role.', ['owner'], <Team />),
  v('audit', 'admin', '', 'Audit log', 'Who did what, and when.', ['owner', 'auditor'], <Audit />),
];

export const VIEWS: View[] = [...BASE, ...registers];

// Which agents belong to which screen.
export const SCREEN_AGENTS: Record<string, number[]> = {
  projects: [4, 22], boq: [2], attendance: [7], wages: [8], dpr: [16], stores: [14, 11], procure: [13, 12], procureplan: [13, 11, 20], finance: [19, 22], accounts: [20, 22], post: [10, 25], search: [9], bookings: [24], recruit: [4, 2, 23, 9, 24, 25, 20, 22],
  tender: [3], schedule: [4, 23], drawings: [5], rfis: [6], subcontracts: [13, 19], quotes: [12, 13], orders: [14], equipment: [15], quality: [17], safety: [18], cashplan: [20], handover: [21], compliance: [21], reports: [20, 22],
};
