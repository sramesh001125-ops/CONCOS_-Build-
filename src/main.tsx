import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { SAMPLE, setToken } from './ui.tsx';
import './style.css';
const start = () => createRoot(document.getElementById('root')!).render(<App />);
if (SAMPLE && SAMPLE !== 'public') fetch('/sample/tour').then((r) => r.json()).then((tokens) => setToken(tokens[SAMPLE!])).finally(start);
else start();
