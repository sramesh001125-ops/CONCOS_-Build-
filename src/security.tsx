// PIN change and the one-time recovery code.
import { useState } from 'react';
import { api, setToken, useAct, useApp, Form } from './ui.tsx';

export function Security() {
  const { t } = useApp(); const act = useAct(); const [code, setCode] = useState('');
  const pin = { k: 'current', label: 'Current PIN', type: 'password' as const };
  return <>
    <h3>{t('Recovery code')}</h3>
    <p className="hint">{t('SMS is not connected, so a forgotten PIN is reset with a code you save now. Write it down. It is shown once and works once.')}</p>
    {code && <p className="card"><b data-private>{code}</b></p>}
    <Form button="Create a recovery code" fields={[pin]} onSubmit={(v) => act(async () => setCode((await api('/auth/recovery-code', v)).code), 'Code created')} />
    <h3>{t('Change PIN')}</h3>
    <Form button="Change PIN" fields={[pin, { k: 'pin', label: 'New PIN (6 digits or more)', type: 'password' }]} onSubmit={(v) => act(async () => { const r = await api('/auth/pin', v); setToken(r.token); }, 'PIN changed')} />
  </>;
}
