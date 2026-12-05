// Site photos: made smaller on the phone, then saved with the project.
import { useState } from 'react';
import { api, useData, useAct, useApp, today } from './ui.tsx';

async function shrink(file: File) {
  const img = await createImageBitmap(file);
  for (const [side, q] of [[1000, 0.7], [800, 0.6], [640, 0.5]]) {
    const k = Math.min(1, side / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const data = c.toDataURL('image/jpeg', q);
    if (data.length <= 400_000) return data;
  }
  throw new Error('This photo is too large');
}

export function Photos({ pid }: { pid: string }) {
  const { t, user, say } = useApp(); const act = useAct();
  const [list, reload] = useData<any[]>(`/photos/${pid}`); const [caption, setCaption] = useState('');
  return <>
    <h3>{t('Site photos')}</h3>
    <p className="hint">{t('Photos are records only. No quantity is measured from them and no work is certified by them.')}</p>
    {['owner', 'manager', 'engineer', 'supervisor'].includes(user.role) && <>
      <label>{t('Caption')}<input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={200} /></label>
      <label>{t('Take or choose a photo')}<input type="file" accept="image/*" onChange={(e) => {
        const f = e.target.files?.[0]; e.target.value = '';
        if (!f) return;
        if (!caption.trim()) return say('Write a caption first');
        act(async () => { await api(`/photos/${pid}`, { data: await shrink(f), caption, date: today() }); setCaption(''); reload(); }, 'Saved');
      }} /></label></>}
    <div className="grid">{list?.map((p) => <figure className="photo" key={p.id}><img src={p.data} alt={p.caption} loading="lazy" /><figcaption><small>{p.date} · {p.caption} · {p.by}</small>
      {['owner', 'manager'].includes(user.role) && <button className="alt small" onClick={() => act(async () => { await api('/photo-share', { id: p.id }); reload(); }, 'Saved')}>{t(p.shared ? 'Hide from client' : 'Show to client')}</button>}</figcaption></figure>)}</div>
  </>;
}
