// Where the agents are seen working: give a job, watch each specialist, approve or reject what they propose.
import { useEffect, useRef, useState } from 'react';
import { api, useData, useAct, useApp, Form, listen, SAMPLE } from './ui.tsx';
import { ProjectPicker, lastProject } from './construction.tsx';
import { GROUPS } from '../shared/catalog.ts';

const staff = ['owner', 'manager', 'engineer', 'supervisor', 'storekeeper', 'accountant', 'auditor'];
const pct = (n: number) => `${Math.round(n * 100)}% sure`;
const STATUS: Record<string, string> = { done: 'Done', awaiting_approval: 'Waiting for your approval', needs_human: 'A person must check', paused: 'Paused', running: 'Running' };

function Sources({ list }: { list: string[] }) {
  return list.length ? <details className="src"><summary>{list.length} source(s)</summary><code>{list.join(', ')}</code></details> : null;
}

export function Approvals({ list, onChange }: { list: any[]; onChange: () => void }) {
  const act = useAct(); const [busy, setBusy] = useState('');
  const decide = async (id: string, approve: boolean) => { setBusy(id); await act(async () => {
    const after = await api<any[]>('/agent/decide', { id, approve }); const p = after.find((x) => x.id === id);
    onChange(); if (p?.status === 'failed') throw new Error(p.error);
  }, approve ? 'Approved and done' : 'Rejected'); setBusy(''); };
  return <>{list.map((p) => <div className="card approval" key={p.id}>
    <small>🤖 {p.agentName} proposes · {pct(p.confidence)}</small>
    <b>{p.title}</b><div>{p.why}</div><Sources list={p.sources} />
    {p.status === 'failed' && <div className="alert">Could not be done: {p.error}</div>}
    {p.canDecide ? <div className="row"><button disabled={busy === p.id} onClick={() => decide(p.id, true)}>✔ Approve</button><button className="alt" disabled={busy === p.id} onClick={() => decide(p.id, false)}>✖ Reject</button></div>
      : <div className={p.status === 'done' ? 'ok' : 'warn'}>{p.status === 'pending' ? 'Waiting for a person with the right role' : `${p.status === 'running' ? 'Interrupted: check the record before doing it again' : p.status}${p.decidedByName ? ` · ${p.decidedByName}` : ''}`}</div>}
  </div>)}</>;
}

export function JobCard({ job, onChange, part }: { job: any; onChange: (job: any) => void; part?: 'actions' | 'steps' }) {
  const act = useAct();
  const reload = () => api(`/agent/job/${job.id}`).then(onChange);
  const resume = (recheck: boolean) => act(async () => onChange(await api('/agent/resume', { id: job.id, recheck })), 'Done');
  // Bring a new result into view; on a phone it would otherwise be below the fold.
  const top = useRef<HTMLElement>(null);
  useEffect(() => { if (!part) top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [job.id]);
  return <section className="job" ref={top}>
    {part !== 'steps' && <div className="card"><b>“{job.goal}”</b>
      <div><span className="tag">{STATUS[job.status] ?? job.status}</span></div>
      {job.summary && <p>{job.summary}</p>}
      <small>{job.steps.length} agent(s) · {job.ms} ms · planned by {job.planner} · model cost ${job.costUsd.toFixed(4)}</small>
      <div className="row">
        {['paused', 'needs_human'].includes(job.status) && <button onClick={() => resume(false)}>▶ Resume</button>}
        <button className="alt" onClick={() => resume(true)}>🔄 Check again</button>
      </div>
    </div>}
    {part !== 'steps' && job.proposals.length > 0 && <><h3>Actions</h3><Approvals list={job.proposals} onChange={reload} /></>}
    {part !== 'actions' && <><h3>What each agent did</h3>
    {job.steps.map((s: any, i: number) => {
      const open = (s.findings ?? []).filter((f: any) => f.severity !== 'ok');
      const worst = open.some((f: any) => f.severity === 'alert') ? 'alert' : open.length ? 'warn' : 'ok';
      const mark = s.status === 'failed' ? '⛔' : s.status === 'skipped' ? '⏭️' : s.status === 'pending' ? '⏳' : worst === 'alert' ? '🔴' : worst === 'warn' ? '🟡' : '🟢';
      return <details className="card step" key={s.agent} open={worst === 'alert'}>
        <summary>{mark} <b>{i + 1}. {s.name}</b> <small>{s.status === 'done' ? open.length ? `${open.length} to look at` : 'all clear' : s.status}{s.attempts > 1 ? ` · ${s.attempts} attempts` : ''}</small></summary>
        <small>{s.why}</small>
        {s.error && <div className="warn">{s.error}</div>}
        {(s.findings ?? []).map((f: any, n: number) => <div className="finding" key={n}><div className={f.severity}>{f.finding}</div><small>{f.action} · {pct(f.confidence)}{f.needsHuman ? ' · needs a person' : ''}</small><Sources list={f.sources} /></div>)}
      </details>;
    })}
    <details className="card"><summary>📜 Step by step log ({job.log.length})</summary>{job.log.map((l: any, i: number) => <div className="finding" key={i}><small>{new Date(l.at).toLocaleTimeString()} · <b>{l.who}</b></small><div>{l.what}</div></div>)}</details></>}
  </section>;
}

const EXAMPLES: Record<string, string[]> = {
  staff: ['Morning check of everything', 'Arrange cement and steel for the next slab', 'Need 2 masons in Miyapur tomorrow at 900', 'Are we late on schedule or deliveries?', 'Compare quotations and pick a vendor', 'Check wages, billing and cash'],
  hirer: ['Need 1 painter in Miyapur tomorrow at 850', 'Find workers for my posted work', 'What is pending on my bookings?'],
  worker: ['Find work for me', 'What is pending on my bookings?'],
};

// In the walkthrough, a finished job is shown directly so it appears in the video and PDF.
function SampleJob({ stepsOnly }: { stepsOnly: boolean }) {
  const [data] = useData<any>('/agent/overview'); const [job] = useData<any>(data?.jobs[0] ? `/agent/job/${data.jobs[0].id}` : null);
  if (!job) return data && !data.jobs.length ? <p>Say what you need, then tap Run agents. Findings and approvals appear here.</p> : <p>Loading...</p>;
  return <JobCard job={job} onChange={() => {}} part={stepsOnly ? 'steps' : 'actions'} />;
}

export function Command() {
  if (SAMPLE) return <SampleJob stepsOnly={location.hash.endsWith('/steps')} />;
  return <LiveCommand />;
}

function LiveCommand() {
  const { user, lang, say } = useApp(); const act = useAct();
  const isStaff = staff.includes(user.role);
  const [data, reload] = useData<any>('/agent/overview');
  const [projects] = useData<any[]>(isStaff ? '/projects' : null);
  const [pid, setPid] = useState(''); const [goal, setGoal] = useState(''); const [job, setJob] = useState<any>(null); const [busy, setBusy] = useState(false); const [demo, setDemo] = useState(''); const [practice, setPractice] = useState<any>(null);
  const projectId = pid || lastProject || projects?.[0]?.id;
  const examples = EXAMPLES[isStaff ? 'staff' : user.role === 'worker' ? 'worker' : 'hirer'];
  const run = async (text: string) => {
    if (busy) return; setBusy(true); setJob(null); setGoal(text);
    await act(async () => { setJob(await api('/agent/run', { goal: text, projectId, ...(demo === 'pause' ? { stopAfter: 2 } : {}) })); reload(); }, 'Agents finished');
    setBusy(false);
  };
  const refresh = (j: any) => { setJob(j); reload(); };
  return <>
    <div className="card">
      <label>Tell the agents what you want, in plain words<textarea rows={2} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="e.g. Arrange cement and steel for the next slab" /></label>
      {isStaff && !!projects?.length && <div className="row"><label>Project<select value={projectId} onChange={(e) => setPid(e.target.value)}>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div>}
      <div className="row"><button disabled={busy} onClick={() => run(goal.trim() || examples[0])}>{busy ? 'Working…' : '🤖 Run agents'}</button><button className="alt" onClick={() => listen(lang, setGoal, say)}>🎤 Speak</button></div>
      <div className="chips">{examples.map((x) => <button key={x} className="alt small" onClick={() => run(x)}>{x}</button>)}</div>
      {isStaff && <label className="check"><input type="checkbox" checked={demo === 'pause'} onChange={(e) => setDemo(e.target.checked ? 'pause' : '')} />Demo: stop after 2 agents, to show that Resume continues from there</label>}
    </div>
    {user.role === 'owner' && projects && !projects.length && <div className="card"><b>Nothing to check yet?</b><p>Add invented practice records to try every agent. Only for an empty company.</p>
      <button onClick={() => act(async () => setPractice(await api('/practice', {})), 'Practice data added')}>Load practice data</button></div>}
    {practice && <div className="card approval"><b>Practice sign-ins (shown once)</b><div>PIN for all: <b>{practice.pin}</b></div>{Object.entries(practice.logins).map(([k, v]) => <div key={k}>{k}: {v as string}</div>)}<button onClick={() => location.reload()}>Continue</button></div>}
    {job && <JobCard job={job} onChange={refresh} />}
    {!job && !!data?.approvals.length && <><h3>Waiting for your approval ({data.approvals.length})</h3><Approvals list={data.approvals} onChange={reload} /></>}
    {!!data?.jobs.length && <><h3>Earlier jobs</h3>{data.jobs.slice(0, 6).map((j: any) => <div className="item" key={j.id}><span>{j.goal}<br /><small>{STATUS[j.status] ?? j.status} · {j.byName} · {new Date(j.at).toLocaleString()}</small></span><button className="alt" onClick={() => act(async () => { setJob(await api(`/agent/job/${j.id}`)); window.scrollTo(0, 0); }, 'Opened')}>Open</button></div>)}</>}
    {!!data?.messages.length && <><h3>Approved follow-ups (kept here, not sent outside)</h3>{data.messages.map((m: any) => <div className="card" key={m.id}><small>To {m.to} · approved by {m.by}</small><div>{m.text}</div></div>)}</>}
    {['owner', 'manager'].includes(user.role) && <details className="add"><summary>⚙️ Minimum daily wage: {data?.minWage ? `Rs ${data.minWage}` : 'not set'}</summary>
      <Form fields={[{ k: 'minWage', label: 'Your minimum daily wage (Rs), from the notification that applies to you', type: 'number' }]} onSubmit={(v) => act(async () => { await api('/agent/settings', v); reload(); })} /></details>}
    <p><small>Agents read records and propose. Nothing is changed, ordered, booked or sent without a named person approving it. {data?.model}</small></p>
  </>;
}

export function AgentMap() {
  const [data] = useData<any>('/agent/overview');
  if (!data) return <p>Loading...</p>;
  return <>
    <div className="card flow"><b>How a job flows</b>{['Your words (typed or spoken)', 'Managing agent plans', 'Specialist agents read records', 'Findings with sources and confidence', 'A person approves', 'The normal app does the action', 'Auditor rechecks, everything is logged'].map((x, i) => <div key={x}>{i ? '↓ ' : ''}{x}</div>)}</div>
    {GROUPS.map((g) => <section key={g.id}><h3>{g.icon} {g.name}</h3>{data.agents.filter((a: any) => g.agents.includes(a.id)).map((a: any) => <div className="card" key={a.id}><b>🤖 {a.id}. {a.name}</b> <span className={`tag ${a.status}`}>{a.status}</span><div>{a.what}</div></div>)}</section>)}
    <div className="card"><b>For other software (MCP)</b><p>These agents are also an MCP server at <code>/mcp</code>, using a signed-in person's token. It has no approval tool.</p></div>
  </>;
}

/** A small panel placed under a work screen: runs just the agents that belong to it. */
export function ScreenAgents({ ids }: { ids: number[] }) {
  const { user } = useApp(); const act = useAct(); const [job, setJob] = useState<any>(null); const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    await act(async () => {
      const projects = staff.includes(user.role) ? await api<any[]>('/projects') : [];
      const projectId = projects.find((p) => p.id === lastProject)?.id ?? projects[0]?.id;
      setJob(await api('/agent/run', { goal: 'Check this screen', agents: ids, projectId }));
    }, 'Agents finished');
    setBusy(false);
  };
  return <section className="screenagents"><button className="alt" disabled={busy} onClick={run}>🤖 {busy ? 'Working…' : 'Ask the agent for this screen'}</button>{job && <JobCard job={job} onChange={setJob} />}</section>;
}

const SAMPLE_GOAL = 'Pick a vendor for the switchgear package, order by 2026-12-15';

/** Bid documents in, a cited recommendation out. The four specialists cite file and line. */
export function ProcureDocs() {
  const { user } = useApp(); const act = useAct();
  const [samples] = useData<any[]>('/procure/samples'); const [jobs, reload] = useData<any[]>('/procure/jobs');
  const [job, setJob] = useState<any>(null); const [files, setFiles] = useState<{ name: string; text: string }[]>([]); const [busy, setBusy] = useState(false);
  const start = async (body: object) => { setBusy(true); await act(async () => { setJob(await api('/procure/start', body)); reload(); }, 'Specialists finished'); setBusy(false); };
  const read = async (list: FileList | null) => setFiles(await Promise.all(Array.from(list ?? []).map(async (f) => ({ name: f.name.replace(/[^\w.-]/g, '-'), text: await f.text() }))));
  const d = job?.decision;
  return <>
    <div className="card"><b>Try the invented sample packages</b><div className="chips">{(samples ?? []).map((x: any) => { const name = typeof x === 'string' ? x : x.id ?? x.name; return <button key={name} className="alt" disabled={busy} onClick={() => start({ sample: name, goal: name.startsWith('alpha') ? SAMPLE_GOAL : 'Pick a vendor for this package, order by 2026-12-15' })}>{name}</button>; })}</div></div>
    <details className="add"><summary>➕ Use your own documents</summary>
      <p><small>Text files (.md, .txt, .csv), named starting with project, scope, spec, policy, vendors, bid or datasheet.</small></p>
      <input type="file" multiple accept=".md,.txt,.csv" onChange={(e) => read(e.target.files)} />
      {files.length > 0 && <Form button="Start" fields={[{ k: 'goal', label: 'What do you want decided?', value: 'Recommend a vendor' }]} onSubmit={(v) => start({ goal: v.goal, docs: files })} />}
    </details>
    {busy && <p>Specialists are reading…</p>}
    {job && <>
      <div className="card"><b>{job.goalText}</b><div><span className="tag">{STATUS[job.status] ?? job.status}</span></div>
        {d && <p>{d.recommended ? <>Recommended: <b>{d.recommended}</b> · {pct(d.confidence)}</> : <b className="warn">No recommendation yet. A person must check.</b>}</p>}
        {d?.why.map((w: string, i: number) => <div key={i}>• {w}</div>)}
        <small>{job.documents.length} documents · {job.msTotal} ms · model: {job.model} · ${job.costUsd.toFixed(4)}</small></div>
      {d?.ranking.map((r: any) => <div className="card" key={r.vendor}><b>{r.vendor}</b><div>Quoted {r.quoted} · like for like {r.levelled}</div><small>Pre-qualification {r.prequalification} · {r.deviations} deviation(s) · arrives {r.latestArrival ?? 'not established'}</small></div>)}
      {Object.values<any>(job.steps).filter((s) => s.output).map((s) => <details className="card" key={s.output.specialist}><summary>🤖 <b>{s.output.title ?? s.output.specialist}</b> <small>{s.output.findings.length} finding(s)</small></summary>
        {s.output.findings.map((f: any, i: number) => <div className="finding" key={i}><div>{f.vendor ? `${f.vendor}: ` : ''}{f.text}</div>{f.evidence.map((e: any, n: number) => <small key={n} className="src">📄 {e.doc} line {e.line}: “{e.quote}”<br /></small>)}</div>)}</details>)}
      {job.questions.length > 0 && <div className="card"><b>Questions for a person</b>{job.questions.map((q: string, i: number) => <div key={i}>• {q}</div>)}</div>}
      {job.actions.filter((a: any) => a.status !== 'superseded').map((a: any) => <div className="card approval" key={a.id}><b>{a.title}</b><pre>{a.body}</pre>
        {a.status === 'awaiting_approval' && ['owner', 'manager'].includes(user.role) ? <div className="row">{[true, false].map((yes) => <button key={String(yes)} className={yes ? '' : 'alt'} onClick={() => act(async () => setJob(await api('/procure/decide', { id: job.id, actionId: a.id, approve: yes })), yes ? 'Approved' : 'Rejected')}>{yes ? '✔ Approve' : '✖ Reject'}</button>)}</div> : <small>{a.status.replace('_', ' ')}{a.decidedBy ? ` · ${a.decidedBy}` : ''}</small>}</div>)}
    </>}
    {!job && !!jobs?.length && <><h3>Earlier</h3>{jobs.map((j) => <div className="item" key={j.id}><span>{j.goal}</span><button className="alt" onClick={() => act(async () => setJob(await api(`/procure/job/${j.id}`)), 'Opened')}>Open</button></div>)}</>}
  </>;
}
