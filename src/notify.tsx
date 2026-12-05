// The notification and approval centre.
import { api, useData, useApp } from './ui.tsx';
import { Approvals } from './agents.tsx';

const go = (path: string) => { location.hash = '/' + path; };
const staff = ['owner', 'manager', 'engineer', 'supervisor', 'storekeeper', 'accountant', 'auditor'];

export function ApprovalCentre() {
  const { user } = useApp(); const isStaff = staff.includes(user.role);
  const [data, reload] = useData<any>('/agent/overview'); const [dash] = useData<any>(isStaff ? '/dashboard' : null); const [sms] = useData<any[]>('/rozgar/sms');
  const replies = (sms ?? []).filter((m) => m.code);
  if (!data) return <div className="empty" data-loading>Loading…</div>;
  return <>
    <h3>Agent proposals ({data.approvals.length})</h3>
    {!data.approvals.length && <div className="empty">No agent proposal is waiting for you.</div>}
    <Approvals list={data.approvals} onChange={reload} />
    {dash && <><h3>Other approvals</h3>
      <div className="item"><span>Attendance entries awaiting approval</span><button className="alt small" onClick={() => go('wages')}>{dash.approvals.attendance} · Open</button></div>
      <div className="item"><span>Material indents awaiting your approval</span><button className="alt small" onClick={() => go('stores')}>{dash.approvals.indents} · Open</button></div>
      <h3>Notices from your records</h3>
      {!dash.attention.length && <div className="empty">Nothing flagged.</div>}
      {dash.attention.slice(0, 20).map((a: any, i: number) => <button key={i} className={`attention ${a.level}`} onClick={() => go(a.to)}><i /><span><b>{a.title}</b><br /><small className="hint">{a.sub}</small></span></button>)}</>}
    <h3>Messages needing a reply ({replies.length})</h3>
    {replies.slice(0, 5).map((m) => <div className="item" key={m.id}><span>{m.text}</span><button className="alt small" onClick={() => go('messages')}>Reply</button></div>)}
    {!!data.history.length && <><h3>Decided earlier</h3>{data.history.map((p: any) => <div className="item" key={p.id}><span>{p.title}<br /><small className="hint">{p.agentName}{p.decidedByName ? ` · ${p.decidedByName}` : ''}</small></span><span className={`tag ${p.status === 'done' ? 'good' : p.status === 'failed' ? 'risk' : 'soon'}`}>{p.status}</span></div>)}</>}
  </>;
}
