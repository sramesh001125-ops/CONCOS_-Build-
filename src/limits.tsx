// The visible capability and limitations register.
import { useState } from 'react';
import { CAPABILITIES, DISCLOSURES, STATES, type State } from '../shared/capabilities.ts';
import { useApp } from './ui.tsx';

export function Limits() {
  const { t } = useApp(); const [only, setOnly] = useState<'' | State>('');
  const shown = CAPABILITIES.filter((c) => !only || c.state === only);
  return <>
    <div className="card"><b>{t('Please know')}</b><ul>{DISCLOSURES.map((d) => <li key={d}>{t(d)}</li>)}</ul></div>
    <label>{t('Show')}<select value={only} onChange={(e) => setOnly(e.target.value as State)}><option value="">{t('Everything')} ({CAPABILITIES.length})</option>
      {Object.entries(STATES).map(([k, v]) => <option key={k} value={k}>{t(v)} ({CAPABILITIES.filter((c) => c.state === k).length})</option>)}</select></label>
    {[...new Set(shown.map((c) => c.section))].map((s) => <div className="card" key={s}><b>{s}</b>
      {shown.filter((c) => c.section === s).map((c) => <p key={c.name}><span className={`tag ${c.state === 'T' ? 'good' : c.state === 'N' || c.state === 'B' ? 'soon' : ''}`}>{t(STATES[c.state])}</span> {c.name}{c.note && <><br /><small>{c.note}</small></>}</p>)}</div>)}
  </>;
}
