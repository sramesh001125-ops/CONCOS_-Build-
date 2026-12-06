// Where the agents are seen working: give a job, watch each specialist, approve or reject what they propose.
import { useEffect, useRef, useState } from 'react';
import { Bot, Mic, Play, RotateCcw, Check, X, ShieldCheck, ChevronDown, Plus } from 'lucide-react';
import { takeHandoff } from './dashboard.tsx';
import { api, useData, useAct, useApp, Form, listen, SAMPLE, Confirm } from './ui.tsx';
import { ProjectPicker, lastProject } from './construction.tsx';
import { GROUPS } from '../shared/catalog.ts';

const staff = ['owner', 'manager', 'engineer', 'supervisor', 'storekeeper', 'accountant', 'auditor'];
const pct = (n: number) => `${Math.round(n * 100)}% sure`;
const STATUS: Record<string, string> = { done: 'Done', awaiting_approval: 'Waiting for your approval', needs_human: 'A person must check', paused: 'Paused', running: 'Running' };

function Sources({ list }: { list: string[] }) {
  return list.length ? <details className="src"><summary>{list.length} source(s)</summary><code>{list.join(', ')}</code></details> : null;
}

export function Approvals({ list, onChange }: { list: any[]; onChange: () => void }) {
  const act = useAct(); const [busy, setBusy] = useState(''); const [ask, setAsk] = useState<any>(null);
  const decide = async (id: string, approve: boolean) => { setBusy(id); await act(async () => {
    const after = await api<any[]>('/agent/decide', { id, approve }); const p = after.find((x) => x.id === id);
    onChange(); if (p?.status === 'failed') throw new Error(p.error);
  }, approve ? 'Approved and done' : 'Rejected'); setBusy(''); };
  return <>{ask && <Confirm title="Approve this action?" yes="Yes, approve and do it" onYes={() => decide(ask.id, true)} onClose={() => setAsk(null)}><p><b>{ask.title}</b></p><p className="hint">It runs in your name and is recorded in the audit log.</p></Confirm>}
  {list.map((p) => <div className="card approval" key={p.id}>
    <small><Bot size={14} aria-hidden="true" /> {p.agentName} proposes · <span className={`tag ${p.confidence >= 0.8 ? 'good' : 'watch'}`}>{pct(p.confidence)}</span></small>
    <b>{p.title}</b><div>{p.why}</div><Sources list={p.sources} />
    {p.status === 'failed' && <div className="alert">Could not be done: {p.error}</div>}
    {p.canDecide ? <div className="row"><button disabled={busy === p.id} onClick={() => setAsk(p)}><Check size={16} />Approve</button><button className="alt" disabled={busy === p.id} onClick={() => decide(p.id, false)}><X size={16} />Reject</button></div>
      : <div className={p.status === 'done' ? 'ok' : 'warn'}>{p.status === 'pending' ? 'Waiting for a person with the right role' : `${p.status === 'running' ? 'Interrupted: check the record before doing it again' : p.status}${p.decidedByName ? ` · ${p.decidedByName}` : ''}`}</div>}
  </div>)}</>;
}

const TONE: Record<string, string> = { done: 'good', awaiting_approval: 'watch', needs_human: 'risk', paused: 'soon', running: 'soon' };

function Step({ s, n }: { s: any; n: number }) {
  const open = (s.findings ?? []).filter((f: any) => f.severity !== 'ok');
  const worst = open.some((f: any) => f.severity === 'alert') ? 'alert' : open.length ? 'warn' : 'ok';
  const tone = s.status === 'failed' ? 'alert' : s.status !== 'done' ? 'wait' : worst;
  const label = s.status !== 'done' ? s.status : open.length ? `${open.length} to look at` : 'all clear';
  return <li className={tone}><details className="step" open={worst === 'alert'}>
    <summary><span><b>{n}. {s.name}</b><small>{s.why}</small></span><span className={`tag ${tone === 'alert' ? 'risk' : tone === 'warn' ? 'watch' : tone === 'ok' ? 'good' : 'soon'}`}>{label}{s.attempts > 1 ? ` · ${s.attempts} attempts` : ''} <ChevronDown size={12} /></span></summary>
    {s.error && <div className="warn">{s.error}</div>}
    {(s.findings ?? []).map((f: any, i: number) => <div className="finding" key={i}><div className={f.severity}>{f.finding}</div><small>{f.action} · {pct(f.confidence)}{f.needsHuman ? ' · needs a person' : ''}</small><Sources list={f.sources} /></div>)}
  </details></li>;
}

export function JobCard({ job, onChange, part }: { job: any; onChange: (job: any) => void; part?: 'actions' | 'steps' }) {
  const act = useAct();
  const reload = () => api(`/agent/job/${job.id}`).then(onChange);
  const resume = (recheck: boolean) => act(async () => onChange(await api('/agent/resume', { id: job.id, recheck })), 'Done');
  // Bring a new result into view; on a phone it would otherwise be below the fold.
  const top = useRef<HTMLElement>(null);
  useEffect(() => { if (!part) top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [job.id]);
  // Every status below is the stored state of the job on the server.
  const specialists = job.steps.filter((s: any) => s.agent !== 22), audit = job.steps.filter((s: any) => s.agent === 22);
  const done = job.steps.filter((s: any) => s.status === 'done').length;
  return <section className="job" ref={top}>
    {part !== 'steps' && <div className="card agentbox"><span className="eyebrow">Managing Agent · result</span><b>“{job.goal}”</b>
      <div><span className={`tag ${TONE[job.status] ?? 'soon'}`}>{STATUS[job.status] ?? job.status}</span></div>
      {job.summary && <p style={{ marginTop: 8 }}>{job.summary}</p>}
      <progress max={job.steps.length || 1} value={done} aria-label="Agents finished" />
      <p><small>{done} of {job.steps.length} agent(s) finished · {job.ms} ms · planned by {job.planner} · model cost ${job.costUsd.toFixed(4)}</small></p>
      <div className="row" style={{ margin: 0 }}>
        {['paused', 'needs_human'].includes(job.status) && <button onClick={() => resume(false)}><Play size={16} />Resume</button>}
        <button className="alt" onClick={() => resume(true)}><RotateCcw size={16} />Check again</button>
      </div>
    </div>}
    <div className={part ? '' : 'split'}>
      {part !== 'actions' && <div>
        <div className="card"><b>Execution plan: what each agent did</b><ol className="timeline">{specialists.map((s: any, i: number) => <Step key={s.agent} s={s} n={i + 1} />)}</ol></div>
        {audit.length > 0 && <div className="card"><b><ShieldCheck size={18} aria-hidden="true" /> Independent audit</b><ol className="timeline">{audit.map((s: any) => <Step key={s.agent} s={s} n={specialists.length + 1} />)}</ol></div>}
        <details className="card"><summary>Step by step log ({job.log.length})</summary>{job.log.map((l: any, i: number) => <div className="finding" key={i}><small>{new Date(l.at).toLocaleTimeString()} · <b>{l.who}</b></small><div>{l.what}</div></div>)}</details>
      </div>}
      {part !== 'steps' && <div>{job.proposals.length > 0 ? <><h3 style={{ marginTop: 0 }}>Proposed actions and approvals</h3><Approvals list={job.proposals} onChange={reload} /></> : <div className="empty">This job proposes no action.</div>}</div>}
    </div>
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
  if (!job) return data && !data.jobs.length ? <p>Say what you need, then tap Run agents. Findings and approvals appear here.</p> : <p data-loading>Loading…</p>;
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
  const [pid, setPid] = useState(''); const [goal, setGoal] = useState(takeHandoff); const [job, setJob] = useState<any>(null); const [busy, setBusy] = useState(false); const [demo, setDemo] = useState(''); const [practice, setPractice] = useState<any>(null);
  const projectId = pid || lastProject || projects?.[0]?.id;
  const examples = EXAMPLES[isStaff ? 'staff' : user.role === 'worker' ? 'worker' : 'hirer'];
  const run = async (text: string) => {
    if (busy) return; setBusy(true); setJob(null); setGoal(text);
    await act(async () => { setJob(await api('/agent/run', { goal: text, projectId, ...(demo === 'pause' ? { stopAfter: 2 } : {}) })); reload(); }, 'Agents finished');
    setBusy(false);
  };
  const refresh = (j: any) => { setJob(j); reload(); };
  return <>
    <div className="card agentbox">
      <span className="eyebrow">Managing Agent · one instruction, many specialists, your approval</span>
      <label>Tell the agents what you want, in plain words<textarea rows={2} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="e.g. Arrange cement and steel for the next slab" /></label>
      {isStaff && !!projects?.length && <div className="row"><label>Project<select value={projectId} onChange={(e) => setPid(e.target.value)}>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div>}
      <div className="row"><button disabled={busy} onClick={() => run(goal.trim() || examples[0])}><Bot size={18} />{busy ? 'Working…' : 'Run agents'}</button><button className="alt" onClick={() => listen(lang, setGoal, say)}><Mic size={18} />Speak</button></div>
      <div className="chips">{examples.map((x) => <button key={x} className="alt small" onClick={() => run(x)}>{x}</button>)}</div>
      {isStaff && <label className="check"><input type="checkbox" checked={demo === 'pause'} onChange={(e) => setDemo(e.target.checked ? 'pause' : '')} />Demo: stop after 2 agents, to show that Resume continues from there</label>}
    </div>
    {user.role === 'owner' && projects && !projects.length && <div className="card"><b>Nothing to check yet?</b><p>Add invented practice records to try every agent. Only for an empty company.</p>
      <button onClick={() => act(async () => setPractice(await api('/practice', {})), 'Practice data added')}>Load practice data</button></div>}
    {practice && <div className="card approval"><b>Practice sign-ins (shown once)</b><div>PIN for all: <b>{practice.pin}</b></div>{Object.entries(practice.logins).map(([k, v]) => <div key={k}>{k}: {v as string}</div>)}<button onClick={() => location.reload()}>Continue</button></div>}
    {job && <JobCard job={job} onChange={refresh} />}
    {!job && !!data?.approvals.length && <><h3>Waiting for your approval ({data.approvals.length})</h3><Approvals list={data.approvals} onChange={reload} /></>}
    {!!data?.jobs.length && <><h3>Job history</h3>{data.jobs.slice(0, 30).map((j: any) => <div className="item" key={j.id}><span>{j.goal}<br /><small>{STATUS[j.status] ?? j.status} · {j.byName} · {new Date(j.at).toLocaleString()}</small></span><button className="alt" onClick={() => act(async () => { setJob(await api(`/agent/job/${j.id}`)); window.scrollTo(0, 0); }, 'Opened')}>Open</button></div>)}</>}
    {!!data?.messages.length && <><h3>Approved follow-ups (kept here, not sent outside)</h3>{data.messages.map((m: any) => <div className="card" key={m.id}><small>To {m.to} · approved by {m.by}</small><div>{m.text}</div></div>)}</>}
    {['owner', 'manager'].includes(user.role) && <details className="add"><summary>Minimum daily wage: {data?.minWage ? `Rs ${data.minWage}` : 'not set'}</summary>
      <Form fields={[{ k: 'minWage', label: 'Your minimum daily wage (Rs), from the notification that applies to you', type: 'number' }]} onSubmit={(v) => act(async () => { await api('/agent/settings', v); reload(); })} /></details>}
    <p><small>Agents read records and propose. Nothing is changed, ordered, booked or sent without a named person approving it. {data?.model}</small></p>
  </>;
}

export function AgentMap() {
  const [data] = useData<any>('/agent/overview');
  if (!data) return <p data-loading>Loading…</p>;
  return <>
    <div className="card flow"><b>How a job flows</b>{['Your words (typed or spoken)', 'Managing agent plans', 'Specialist agents read records', 'Findings with sources and confidence', 'A person approves', 'The normal app does the action', 'Auditor rechecks, everything is logged'].map((x, i) => <div key={x}>{i ? '↓ ' : ''}{x}</div>)}</div>
    {GROUPS.map((g) => <section key={g.id}><h3>{g.name}</h3>{data.agents.filter((a: any) => g.agents.includes(a.id)).map((a: any) => <div className="card" key={a.id}><b>{a.id}. {a.name}</b> <span className={`tag ${a.status}`}>{a.status}</span><div>{a.what}</div></div>)}</section>)}
    <div className="card"><b>For other software (MCP)</b><p>These agents are also an MCP server at <code>/mcp</code>, using a signed-in person's token. It has no approval tool. Tested with the official MCP SDK client and MCP Inspector; <b>Amber has not been connected.</b></p><p><a href="/mcp/BuildCOSE_MCP_Integration_Guide_v4.2.pdf" download>Download the MCP integration guide (PDF)</a></p></div>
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
  return <section className="screenagents"><button className="alt" disabled={busy} onClick={run}><Bot size={18} />{busy ? 'Working…' : 'Ask the agent for this screen'}</button>{job && <JobCard job={job} onChange={setJob} />}</section>;
}

const SAMPLE_GOAL = 'Pick a vendor for the switchgear package, order by 2026-12-15';

/** Bid documents in, a cited recommendation out. The four specialists cite file and line. */
export function ProcureDocs() {
  const { user } = useApp(); const act = useAct();
  const [samples] = useData<any[]>('/procure/samples'); const [jobs, reload] = useData<any[]>('/procure/jobs');
  const [job, setJob] = useState<any>(null); const [files, setFiles] = useState<{ name: string; text: string }[]>([]); const [busy, setBusy] = useState(false); const [meas, setMeas] = useState<any>(null);
  const measure = async () => { setBusy(true); await act(async () => { setMeas(await api('/procure/measure', { runs: 3 })); }, 'Measured'); setBusy(false); };
  const start = async (body: object) => { setBusy(true); await act(async () => { setJob(await api('/procure/start', body)); reload(); }, 'Specialists finished'); setBusy(false); };
  const read = async (list: FileList | null) => setFiles(await Promise.all(Array.from(list ?? []).map(async (f) => ({ name: f.name.replace(/[^\w.-]/g, '-'), text: await f.text() }))));
  const d = job?.decision;
  return <>
    <div className="card"><b>Try the invented sample packages</b><div className="chips">{(samples ?? []).map((x: any) => { const name = typeof x === 'string' ? x : x.id ?? x.name; return <button key={name} className="alt" disabled={busy} onClick={() => start({ sample: name, goal: name.startsWith('alpha') ? SAMPLE_GOAL : 'Pick a vendor for this package, order by 2026-12-15' })}>{name}</button>; })}</div></div>
    {user?.role === 'owner' && <div className="card"><b>Measure model cost and time</b><p><small>Runs the invented switchgear package 3 times without a model, and 3 times with the model when a key is set on the server. Nothing is estimated when there is no key.</small></p>
      <button className="alt" disabled={busy} onClick={measure}>Measure now</button>
      {meas && <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>{JSON.stringify(meas, null, 2)}</pre>}</div>}
    <details className="add"><summary><Plus size={16} aria-hidden="true" />Use your own documents</summary>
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
      {Object.values<any>(job.steps).filter((s) => s.output).map((s) => <details className="card" key={s.output.specialist}><summary><b>{s.output.title ?? s.output.specialist}</b> <small>{s.output.findings.length} finding(s)</small></summary>
        {s.output.findings.map((f: any, i: number) => <div className="finding" key={i}><div>{f.vendor ? `${f.vendor}: ` : ''}{f.text}</div>{f.evidence.map((e: any, n: number) => <small key={n} className="src">{e.doc} line {e.line}: “{e.quote}”<br /></small>)}</div>)}</details>)}
      {job.questions.length > 0 && <div className="card"><b>Questions for a person</b>{job.questions.map((q: string, i: number) => <div key={i}>• {q}</div>)}</div>}
      {job.actions.filter((a: any) => a.status !== 'superseded').map((a: any) => <div className="card approval" key={a.id}><b>{a.title}</b><pre>{a.body}</pre>
        {a.status === 'awaiting_approval' && ['owner', 'manager'].includes(user.role) ? <div className="row">{[true, false].map((yes) => <button key={String(yes)} className={yes ? '' : 'alt'} onClick={() => act(async () => setJob(await api('/procure/decide', { id: job.id, actionId: a.id, approve: yes })), yes ? 'Approved' : 'Rejected')}>{yes ? 'Approve' : 'Reject'}</button>)}</div> : <small>{a.status.replace('_', ' ')}{a.decidedBy ? ` · ${a.decidedBy}` : ''}</small>}</div>)}
    </>}
    {!job && !!jobs?.length && <><h3>Earlier</h3>{jobs.map((j) => <div className="item" key={j.id}><span>{j.goal}</span><button className="alt" onClick={() => act(async () => setJob(await api(`/procure/job/${j.id}`)), 'Opened')}>Open</button></div>)}</>}
  </>;
}
