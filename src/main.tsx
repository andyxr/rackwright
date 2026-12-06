import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { themePref } from './editor/store.ts';
import './style.css';

themePref.apply(themePref.get());  // before the first paint, so a dark session doesn't flash light

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
