import { Projects, Boq, Workers, Attendance, Wages, Dpr, Team, Audit } from './construction.tsx';
import { Procure, Finance, Agents } from './operations.tsx';
import { Stores } from './stores.tsx';
import { Backup } from './backup.tsx';
import { FindWork, PostWork, FindWorkers, Bookings, Messages, Assist } from './rozgar.tsx';

const staff = ['owner', 'manager', 'engineer', 'supervisor', 'storekeeper', 'accountant', 'auditor'];
const hire = ['owner', 'manager', 'supervisor', 'hirer', 'mastri'];

export interface View { id: string; group: string; icon: string; label: string; help: string; roles: string[]; el: React.ReactNode }
const v = (id: string, group: string, icon: string, label: string, help: string, roles: string[], el: React.ReactNode): View => ({ id, group, icon, label, help, roles, el });

export const VIEWS: View[] = [
  v('projects', 'plan', '🏗️', 'Projects', 'See your projects. Tap "New project" to add one.', staff, <Projects />),
  v('boq', 'plan', '📋', 'BOQ', 'List of work items with quantity and rate. Choose the project first.', staff, <Boq />),
  v('workers', 'site', '👷', 'Workers', 'People who work on your sites and their daily rate.', staff, <Workers />),
  v('attendance', 'site', '✅', 'Attendance', 'Choose project and date. Mark each worker, then tap Save.', ['owner', 'manager', 'supervisor', 'engineer', 'auditor'], <Attendance />),
  v('dpr', 'site', '📝', 'Daily report', 'Type or speak what happened today, then tap Save.', ['owner', 'manager', 'engineer', 'supervisor'], <Dpr />),
  v('rozgar', 'labour', '🔎', 'Find work', 'Open jobs near you. Tap Apply.', ['worker', 'mastri'], <FindWork />),
  v('post', 'labour', '📣', 'Post work', 'Describe the work you need done and tap Post work.', hire, <PostWork />),
  v('search', 'labour', '🧑‍🔧', 'Find workers', 'Post work first. Then send a request to a worker.', hire, <FindWorkers />),
  v('bookings', 'labour', '🤝', 'My bookings', 'Accept, start, complete and pay for work here.', [...hire, 'worker'], <Bookings />),
  v('messages', 'labour', '✉️', 'Messages', 'Practice SMS. Reply 1 for yes or 2 for no.', [...new Set([...hire, 'worker', ...staff])], <Messages />),
  v('assist', 'labour', '🙋', 'Help register', 'Register a worker who has no smartphone.', hire, <Assist />),
  v('procure', 'buy', '🧱', 'Procurement', 'Vendor checks and bid comparison.', ['owner', 'manager', 'engineer', 'storekeeper', 'accountant'], <Procure />),
  v('stores', 'buy', '📦', 'Stores', 'Indent, receive, use and confirm material. Choose the project first.', staff, <Stores />),
  v('wages', 'money', '💵', 'Wages', 'Approve attendance, then see what is due to each worker.', ['owner', 'manager', 'accountant', 'auditor', 'supervisor'], <Wages />),
  v('finance', 'money', '🧾', 'Finance', 'Payment milestones, running bills and ledger.', ['owner', 'accountant', 'auditor'], <Finance />),
  v('agents', 'admin', '🔍', 'Agents', 'Tap "Run checks" to find mistakes and open items.', staff, <Agents />),
  v('backup', 'admin', '💾', 'Backup', 'Copies of your data, and restore.', ['owner'], <Backup />),
  v('team', 'admin', '👥', 'Team', 'Add your staff and choose their role.', ['owner'], <Team />),
  v('audit', 'admin', '📜', 'Audit log', 'Who did what, and when.', ['owner', 'auditor'], <Audit />),
];
