// Plain information pages. The legal ones are drafts and say so.
const PAGES: Record<string, { title: string; draft?: boolean; body: [string, string][] }> = {
  about: { title: 'About BuildCOSE', body: [['What it is', 'A comprehensive integrated construction operating system and employment platform. A RaMYOS initiative.'], ['This version', 'A working demonstration product. Use test data only. SMS is simulated and no money is moved.'], ['AI use', 'Most agents are fixed, traceable rules over your records. If the operator sets a Google Gemini key, instructions and uploaded bid documents may be sent to Google to be read.']] },
  contact: { title: 'Contact and support', body: [['Support', 'Open Help for step-by-step guides.'], ['Contact address', 'A public contact address has not been published for this demonstration version. It will be added before public launch.']] },
  privacy: { title: 'Privacy policy', draft: true, body: [['What is stored', 'Names, mobile numbers, work profiles and the project records you enter. PINs are stored only as one-way hashes.'], ['Where', 'In a database on the server running this app, with automatic backup copies. No separate cloud storage service is used.'], ['Who sees it', 'People in your company according to their role. A worker’s phone number is shown to a hirer only after both confirm. Workers’ profiles are visible to hirers only with consent.'], ['AI model', 'Only if a model key is configured: instruction text and bid documents may be sent to Google Gemini.'], ['Your choices', 'Workers can mark themselves unavailable. Self-service deletion of an account is not built yet.']] },
  terms: { title: 'Terms of service', draft: true, body: [['Demonstration', 'Provided for evaluation. Do not rely on it for live payments, statutory filing or safety decisions. Data may be lost.'], ['Agents', 'Agent findings and proposals are aids. A responsible person must check and approve.'], ['Labour exchange', 'Users must be 18 or older. BuildCOSE is not the employer; the hirer and worker agree the work and payment.'], ['Rates and law', 'Wage floors and tax percentages are the ones you enter. Check them against the law that applies to you.']] },
  accessibility: { title: 'Accessibility', body: [['Aims', 'Large touch targets, keyboard use, visible focus, text that wraps, reduced-motion support, light and dark themes.'], ['Languages', 'English, with partial Hindi and Telugu.'], ['Known gaps', 'Not yet audited with screen readers or against a formal standard. Voice input depends on your browser.']] },
  suppliers: { title: 'Supplier portal: coming soon', body: [['Not built yet', 'Suppliers cannot sign in to BuildCOSE yet.'], ['What works today', 'A construction company records vendors, checks them, enters quotations, compares them, raises purchase orders and records delivery.'], ['Planned', 'A supplier sign-in to receive enquiries, send quotations and update deliveries.']] },
  professionals: { title: 'Engineers, architects and consultants: preview', body: [['How to join today', 'Ask the company owner to add you under Team with the Engineer role. You then get drawings, questions and approvals, schedule, quality and safety.'], ['Not built yet', 'An independent consultant sign-in that works across several companies.']] },
};

export function Info({ page }: { page: string }) {
  const p = PAGES[page] ?? PAGES.about;
  return <article className="auth">
    <h1>{p.title}</h1>
    {p.draft && <p className="msg">Draft for demonstration. Not legal advice. To be reviewed by a qualified person before public use.</p>}
    {p.body.map(([h, text]) => <div className="card" key={h}><b>{h}</b><p style={{ margin: '6px 0 0' }}>{text}</p></div>)}
  </article>;
}
