// The BuildCOSE mark, the start-up screen and its optional sound. Static copies are in public/brand.
import { useEffect, useState } from 'react';
import { SAMPLE, store } from './ui.tsx';

export function Mark({ size = 36, inverse = false }: { size?: number; inverse?: boolean }) {
  const line = inverse ? '#192E4C' : '#fff';
  return <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className="mark">
    <rect width="48" height="48" rx="11" fill={inverse ? '#fff' : '#192E4C'} />
    <g fill="none" strokeLinecap="round" strokeLinejoin="round"><path d="M9 22 24 9.5 39 22M13 20v18h22V20" stroke={line} strokeWidth="2.6" /><path d="M24 20.5 18.5 31h11z" stroke="#E8BD72" strokeWidth="1.7" /></g>
    <g fill="#E8BD72"><circle cx="24" cy="20.5" r="2.9" /><circle cx="18.5" cy="31" r="2.9" /><circle cx="29.5" cy="31" r="2.9" /></g>
  </svg>;
}

export function Logo({ inverse = false, sub = true, size = 38 }: { inverse?: boolean; sub?: boolean; size?: number }) {
  return <span className={`logo ${inverse ? 'inv' : ''}`}><Mark size={size} inverse={inverse} /><span><b translate="no">Build<i>COSE</i></b>{sub && <small>Intelligent construction ecosystem</small>}</span></span>;
}

/** Two soft notes. Browsers may block sound until the person has touched the page. */
export function chime() {
  try {
    const ctx = new AudioContext();
    [523.25, 783.99].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime + i * 0.14;
      o.frequency.value = f; g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.08, at + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
      o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + 0.55);
    });
    setTimeout(() => ctx.close(), 1200);
  } catch { /* no sound on this device */ }
}

const seen = () => { try { return !!sessionStorage.getItem('splash'); } catch { return false; } };

/** Shown once per visit for about a second. Skipped for reduced motion and inside the walkthrough. */
export function Splash() {
  const [show, setShow] = useState(() => !SAMPLE && !seen() && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (!show) return;
    try { sessionStorage.setItem('splash', '1'); } catch { /* storage blocked */ }
    if (store.get('sound') === 'on') chime();
    const id = setTimeout(() => setShow(false), 1500);
    return () => clearTimeout(id);
  }, []);
  if (!show) return null;
  return <div className="splash" onClick={() => setShow(false)} role="presentation">
    <svg viewBox="0 0 200 120" width="220" aria-hidden="true" className="blueprint">
      <path pathLength="1" d="M10 108H190M25 108V68L50 46 75 68V108M43 108V86h14v22" />
      <path pathLength="1" d="M88 108V28h46v80M88 46h46M88 64h46M88 82h46M111 28v80" />
      <path pathLength="1" d="M152 108V14M142 14h46M152 28 170 14M180 14v18M146 108V72h40v36M146 90h40" />
    </svg>
    <Mark size={56} inverse /><b translate="no">BuildCOSE</b><small>Intelligent construction ecosystem</small><em>A RaMYOS Initiative</em>
  </div>;
}
