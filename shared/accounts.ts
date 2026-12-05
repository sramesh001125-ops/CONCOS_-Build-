// Pure double-entry arithmetic: from a list of balanced entries to the usual statements. No I/O here.
import { r2 } from './rules.ts';

export type AccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense';
export interface Account { name: string; type: AccountType; custom?: boolean }
export interface Line { account: string; debit: number; credit: number }
export interface Posting { date: string; memo: string; source: string; ref: string; projectId: string | null; party?: string; lines: Line[] }

const of = (type: AccountType, names: string[]): Account[] => names.map((name) => ({ name, type }));
export const ACCOUNTS: Account[] = [
  ...of('income', ['Contract income', 'Other income']),
  ...of('expense', ['Materials', 'Labour wages', 'Subcontractor charges', 'Equipment hire and repair', 'Fuel', 'Transport', 'Administrative expenses', 'Site expenses', 'Miscellaneous expenses']),
  ...of('asset', ['Cash', 'Receivables', 'Retention receivable', 'Materials in stock', 'Input GST', 'TDS receivable']),
  ...of('liability', ['Payables', 'Wages payable', 'Retention payable', 'Output GST', 'TDS payable', 'Advances from clients']),
  ...of('equity', ['Owner capital']),
];

/** A line that only has one side, so entries stay readable. */
export const dr = (account: string, amount: number): Line => ({ account, debit: r2(amount), credit: 0 });
export const cr = (account: string, amount: number): Line => ({ account, debit: 0, credit: r2(amount) });

/** Debit minus credit for each account. */
export function balances(postings: Posting[]) {
  const out: Record<string, number> = {};
  for (const p of postings) for (const l of p.lines) out[l.account] = r2((out[l.account] ?? 0) + l.debit - l.credit);
  return out;
}

export function statements(postings: Posting[], accounts: Account[]) {
  const bal = balances(postings);
  const typeOf = new Map(accounts.map((a) => [a.name.toLowerCase(), a.type]));
  const trial = Object.entries(bal).filter(([, v]) => v !== 0)
    .map(([account, v]) => ({ account, type: typeOf.get(account.toLowerCase()) ?? 'unclassified', debit: v > 0 ? v : 0, credit: v < 0 ? r2(-v) : 0 }))
    .sort((a, b) => a.type.localeCompare(b.type) || a.account.localeCompare(b.account));
  const total = (xs: number[]) => r2(xs.reduce((s, x) => s + x, 0));
  // Each section is shown with the sign a reader expects.
  const section = (type: string, sign: 1 | -1) => trial.filter((x) => x.type === type).map((x) => ({ account: x.account, amount: r2(sign * (x.debit - x.credit)) }));
  const income = section('income', -1), expense = section('expense', 1);
  const totalIncome = total(income.map((x) => x.amount)), totalExpense = total(expense.map((x) => x.amount));
  const profit = r2(totalIncome - totalExpense);
  // An account nobody has classified yet is listed with the assets, so nothing drops out of the balance sheet.
  const assets = [...section('asset', 1), ...section('unclassified', 1).map((x) => ({ ...x, account: `${x.account} (to be classified)` }))];
  const liabilities = section('liability', -1), equity = [...section('equity', -1), { account: 'Profit to date', amount: profit }];
  return {
    trial: { rows: trial, debit: total(trial.map((x) => x.debit)), credit: total(trial.map((x) => x.credit)) },
    profitLoss: { income, expense, totalIncome, totalExpense, profit },
    balanceSheet: { assets, liabilities, equity, totalAssets: total(assets.map((x) => x.amount)), totalLiabilitiesAndEquity: total([...liabilities, ...equity].map((x) => x.amount)) },
  };
}

/** What each party still owes (sign 1) or is still owed (sign -1) on the given accounts. */
export function byParty(postings: Posting[], accounts: string[], sign: 1 | -1) {
  const out: Record<string, number> = {};
  for (const p of postings) for (const l of p.lines) if (accounts.includes(l.account)) {
    const k = p.party || 'Not named';
    out[k] = r2((out[k] ?? 0) + sign * (l.debit - l.credit));
  }
  return Object.entries(out).filter(([, v]) => v !== 0).map(([party, amount]) => ({ party, amount })).sort((a, b) => b.amount - a.amount);
}
