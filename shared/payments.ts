// Wage payment records. BuildCOSE prepares instructions and records what people report; it never moves money.
export const METHODS = ['upi', 'bank', 'cash', 'other'] as const;
export type Method = (typeof METHODS)[number];
export const PAY_NOTICE = 'UPI and bank transfer payment records are supported. Automated payment execution requires integration with an authorised payment provider and is not live in this demonstration.';
export const PAY_STATUS: Record<string, string> = {
  recorded: 'Recorded by employer', acknowledged: 'Acknowledged by worker', disputed: 'Disputed by worker', failed: 'Failed or reversed',
};
/** Shows only the last four characters. */
export const mask = (v: string) => (v ? `${'•'.repeat(Math.max(0, Math.min(8, v.length - 4)))}${v.slice(-4)}` : '');
export const maskUpi = (v: string) => { const [a, b] = String(v).split('@'); return b ? `${a.slice(0, 2)}•••@${b}` : ''; };
/** A UPI intent link. Opening it is not a payment. */
export const upiLink = (upiId: string, name: string, amount: number, note: string) =>
  `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(name)}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(note.slice(0, 50))}`;
