// One definition per record type. The server enforces it and the screen is drawn from it.
export interface RField { k: string; label: string; type?: 'number' | 'date' | 'area'; options?: string[]; optional?: boolean; editable?: boolean }
export interface Step { from: string; to: string; label: string; roles: string[]; notMaker?: boolean; needs?: string }
export interface Register {
  key: string; view: string; module: number; title: string; icon: string; group: string; help: string; add: string;
  project: boolean; write: string[]; read?: string[]; fields: RField[]; start: string; steps: Step[];
}
const ALL = ['owner', 'manager', 'engineer', 'supervisor', 'storekeeper', 'accountant', 'auditor'];
const MGR = ['owner', 'manager'];
const ENG = ['owner', 'manager', 'engineer'];
const SITE = ['owner', 'manager', 'engineer', 'supervisor'];
const MONEY = ['owner', 'manager', 'accountant', 'auditor'];
const f = (k: string, label: string, extra: Partial<RField> = {}): RField => ({ k, label, ...extra });
const num = (k: string, label: string, extra: Partial<RField> = {}): RField => f(k, label, { type: 'number', ...extra });
const day = (k: string, label: string, extra: Partial<RField> = {}): RField => f(k, label, { type: 'date', ...extra });
const to = (from: string, to: string, label: string, roles: string[], extra: Partial<Step> = {}): Step => ({ from, to, label, roles, ...extra });
const r = (x: Omit<Register, 'view'> & { view?: string }): Register => ({ view: x.view ?? x.key, ...x });

export const REGISTERS: Register[] = [
  r({ key: 'lead', module: 2, title: 'Leads and clients', icon: '📇', group: 'plan', help: 'Enquiries and when to follow up.', add: 'New lead', project: false, write: ENG, start: 'new',
    fields: [f('name', 'Client name'), f('work', 'Work wanted'), num('value', 'Likely value (Rs)'), f('source', 'Source', { options: ['Referral', 'Walk-in', 'Tender notice', 'Online', 'Other'] }), day('followUp', 'Follow up on', { editable: true })],
    steps: [to('new', 'quoted', 'Quoted', ENG), to('quoted', 'won', 'Won', MGR), to('quoted', 'lost', 'Lost', MGR), to('new', 'lost', 'Lost', MGR)] }),
  r({ key: 'tender', module: 3, title: 'Tender and estimation', icon: '🧮', group: 'plan', help: 'Estimates, margin, deposit and submission dates.', add: 'New tender', project: true, write: ENG, read: MONEY.concat('engineer'), start: 'draft',
    fields: [f('title', 'Tender name'), f('client', 'Client'), day('dueDate', 'Submit by'), num('cost', 'Estimated cost (Rs)', { editable: true }), num('price', 'Quoted price (Rs)', { editable: true }), num('emd', 'Earnest money deposit (Rs)', { optional: true })],
    steps: [to('draft', 'submitted', 'Approve and mark submitted', MGR, { notMaker: true }), to('submitted', 'won', 'Won', MGR), to('submitted', 'lost', 'Lost', MGR)] }),
  r({ key: 'task', view: 'schedule', module: 6, title: 'Planning and schedule', icon: '🗓️', group: 'plan', help: 'Activities with dates and progress.', add: 'New activity', project: true, write: ENG, start: 'planned',
    fields: [f('name', 'Activity'), day('start', 'Start'), day('end', 'Finish'), num('progress', 'Progress %', { editable: true }), f('after', 'Cannot start before (activity name)', { optional: true })],
    steps: [to('planned', 'ongoing', 'Start', SITE), to('ongoing', 'done', 'Finished', ENG)] }),
  r({ key: 'drawing', view: 'drawings', module: 7, title: 'Drawings and documents', icon: '📐', group: 'plan', help: 'Drawing numbers and revisions. Only approved ones should be used on site.', add: 'New drawing', project: true, write: ENG, start: 'received',
    fields: [f('number', 'Drawing number'), f('name', 'Title'), f('revision', 'Revision'), f('discipline', 'Discipline', { options: ['Architecture', 'Structure', 'Electrical', 'Plumbing', 'Other'] })],
    steps: [to('received', 'approved', 'Approve for site', MGR, { notMaker: true }), to('approved', 'superseded', 'Supersede', ENG), to('received', 'superseded', 'Supersede', ENG)] }),
  r({ key: 'rfi', view: 'rfis', module: 8, title: 'Submittals and RFIs', icon: '❓', group: 'plan', help: 'Questions and approvals waiting on others.', add: 'New RFI or submittal', project: true, write: SITE, start: 'open',
    fields: [f('type', 'Type', { options: ['RFI', 'Submittal'] }), f('subject', 'Subject'), f('to', 'Waiting on'), day('due', 'Answer needed by'), f('detail', 'Question', { type: 'area' }), f('answer', 'Answer', { type: 'area', optional: true, editable: true })],
    steps: [to('open', 'answered', 'Mark answered', SITE, { needs: 'answer' }), to('answered', 'closed', 'Close', ENG)] }),
  r({ key: 'subcontract', view: 'subcontracts', module: 13, title: 'Subcontractors and work orders', icon: '🧾', group: 'buy', help: 'Work orders, retention and amount billed.', add: 'New work order', project: true, write: ENG, read: MONEY.concat('engineer'), start: 'draft',
    fields: [f('vendor', 'Subcontractor'), f('scope', 'Scope of work'), num('value', 'Order value (Rs)'), day('start', 'Start'), day('end', 'Finish'), num('retentionPct', 'Retention %'), num('billed', 'Billed so far (Rs)', { editable: true, optional: true })],
    steps: [to('draft', 'approved', 'Approve', MGR, { notMaker: true }), to('approved', 'completed', 'Completed', MGR)] }),
  r({ key: 'quote', view: 'quotes', module: 14, title: 'Quotations', icon: '📨', group: 'buy', help: 'Quotations received. Agents compare those with the same enquiry name.', add: 'New quotation', project: true, write: ENG.concat('storekeeper', 'accountant'), start: 'received',
    fields: [f('enquiry', 'Enquiry name'), f('vendor', 'Vendor'), num('amount', 'Amount (Rs)'), f('leftOut', 'What is left out', { optional: true }), num('leftOutCost', 'Cost of that (blank if unknown)', { optional: true, editable: true }), num('leadDays', 'Delivery in days'), day('validTill', 'Valid till')],
    steps: [to('received', 'withdrawn', 'Withdraw', ENG)] }),
  r({ key: 'po', view: 'orders', module: 14, title: 'Purchase orders', icon: '🛒', group: 'buy', help: 'Orders placed and when they should arrive.', add: 'New order', project: true, write: ENG.concat('accountant'), start: 'draft',
    fields: [f('enquiry', 'Enquiry name'), f('vendor', 'Vendor'), num('amount', 'Amount (Rs)'), day('due', 'Delivery due', { editable: true })],
    steps: [to('draft', 'issued', 'Approve and issue', MGR, { notMaker: false }), to('issued', 'delivered', 'Delivered', ENG.concat('storekeeper')), to('draft', 'cancelled', 'Cancel', MGR), to('issued', 'cancelled', 'Cancel', MGR)] }),
  r({ key: 'equipment', module: 17, title: 'Equipment and fuel', icon: '🚜', group: 'site', help: 'Daily hours, fuel and breakdowns.', add: 'New log', project: true, write: SITE, start: 'logged',
    fields: [f('machine', 'Machine'), day('date', 'Date'), num('hours', 'Hours worked'), num('fuel', 'Diesel (litres)'), f('condition', 'Condition', { options: ['Working', 'Needs service', 'Breakdown'] })],
    steps: [to('logged', 'checked', 'Checked', ENG, { notMaker: true })] }),
  r({ key: 'quality', module: 19, title: 'Quality and snags', icon: '🔬', group: 'site', help: 'Checks, defects and who verified the fix.', add: 'New check', project: true, write: SITE, start: 'open',
    fields: [f('area', 'Place'), f('check', 'What was checked'), f('result', 'Result', { options: ['Pass', 'Fail'] }), f('note', 'Note', { optional: true, editable: true })],
    steps: [to('open', 'fixed', 'Marked fixed', SITE), to('fixed', 'verified', 'Verify', ENG, { notMaker: true }), to('open', 'verified', 'Verify pass', ENG, { notMaker: true })] }),
  r({ key: 'safety', module: 20, title: 'Safety and heat', icon: '⛑️', group: 'site', help: 'Incidents, near misses, toolbox talks and heat checks.', add: 'New safety entry', project: true, write: SITE, start: 'open',
    fields: [f('type', 'Type', { options: ['Toolbox talk', 'Near miss', 'Incident', 'Heat check', 'Permit to work'] }), day('date', 'Date'), f('detail', 'What happened'), f('severity', 'Severity', { options: ['Low', 'Medium', 'High'] }), num('tempC', 'Temperature °C', { optional: true })],
    steps: [to('open', 'closed', 'Close', ENG)] }),
  r({ key: 'change', view: 'changes', module: 22, title: 'Change orders and claims', icon: '🔁', group: 'money', help: 'Extra work, its price and days, and approval.', add: 'New change', project: true, write: ENG, read: MONEY.concat('engineer'), start: 'proposed',
    fields: [f('title', 'Change'), f('reason', 'Reason'), num('amount', 'Amount (Rs)'), num('days', 'Extra days')],
    steps: [to('proposed', 'approved', 'Approve', MGR, { notMaker: true }), to('proposed', 'rejected', 'Reject', MGR)] }),
  r({ key: 'cash', view: 'cashplan', module: 25, title: 'Expected receipts and payments', icon: '📅', group: 'money', help: 'Money expected in or out, with dates.', add: 'New expected item', project: true, write: ['owner', 'accountant'], read: MONEY, start: 'expected',
    fields: [f('direction', 'In or out', { options: ['Receipt', 'Payment'] }), f('party', 'Party'), num('amount', 'Amount (Rs)'), day('due', 'Expected on', { editable: true }), num('gstPct', 'GST % (for export)', { optional: true }), num('tdsPct', 'TDS % (for export)', { optional: true })],
    steps: [to('expected', 'settled', 'Settled', ['owner', 'accountant'])] }),
  r({ key: 'handover', module: 23, title: 'Client handover', icon: '🔑', group: 'handover', help: 'What must be given to the client before handover.', add: 'New handover item', project: true, write: ENG, start: 'pending',
    fields: [f('item', 'Item'), f('note', 'Note', { optional: true, editable: true })],
    steps: [to('pending', 'ready', 'Ready', ENG), to('ready', 'accepted', 'Client accepted', MGR, { notMaker: true })] }),
  r({ key: 'warranty', module: 23, title: 'Warranties and defect liability', icon: '🛡️', group: 'handover', help: 'Assets handed over, their warranty and defect liability dates.', add: 'New asset or warranty', project: true, write: ENG, start: 'active',
    fields: [f('asset', 'Asset or work'), f('vendor', 'Given by'), day('from', 'From'), day('till', 'Valid till', { editable: true }), f('terms', 'Terms', { optional: true })],
    steps: [to('active', 'closed', 'Close', MGR)] }),
  r({ key: 'service', module: 23, title: 'Maintenance and service', icon: '🔧', group: 'handover', help: 'Repair requests, service visits and annual maintenance contracts.', add: 'New request or contract', project: true, write: SITE, start: 'open',
    fields: [f('type', 'Type', { options: ['Repair request', 'Scheduled service', 'Annual maintenance contract'] }), f('subject', 'Subject'), day('due', 'Due or renewal date', { editable: true }), num('cost', 'Cost (Rs)', { optional: true, editable: true }), f('note', 'Work done', { optional: true, editable: true })],
    steps: [to('open', 'done', 'Work done', SITE, { needs: 'note' }), to('done', 'closed', 'Close', MGR)] }),
  r({ key: 'environment', module: 27, title: 'Environment records', icon: '🌱', group: 'handover', help: 'Waste, water, power, fuel, dust and noise as measured. No emissions are estimated.', add: 'New reading', project: true, write: SITE, start: 'recorded',
    fields: [f('type', 'What was measured', { options: ['Construction waste', 'Material reused or recycled', 'Water', 'Electricity', 'Fuel', 'Dust', 'Noise'] }), day('date', 'Date'), num('quantity', 'Quantity'), f('unit', 'Unit'), f('source', 'Measured how', { options: ['Meter', 'Weighbridge', 'Bill', 'Instrument', 'Estimate'] })],
    steps: [to('recorded', 'checked', 'Checked', ENG, { notMaker: true })] }),
  r({ key: 'compliance', module: 27, title: 'Compliance register', icon: '📑', group: 'handover', help: 'Licences, insurance and registrations with expiry dates.', add: 'New item', project: false, write: MGR.concat('accountant'), start: 'valid',
    fields: [f('item', 'Licence or record'), f('number', 'Number'), day('validTill', 'Valid till', { editable: true })],
    steps: [to('valid', 'closed', 'No longer needed', MGR)] }),
];
export const REGISTER = Object.fromEntries(REGISTERS.map((x) => [x.key, x]));
export const READERS = (x: Register) => x.read ?? ALL;
