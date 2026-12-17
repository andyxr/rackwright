// About: what the app is and who made it.
import { useEffect } from 'react';
import logo from '../assets/rackwright.svg';

export function AboutDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="builder-backdrop" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="export about" role="dialog" aria-modal="true" aria-label="About Rackwright">
        <header><strong>About</strong></header>
        <div className="export-body">
          <img src={logo} alt="Rackwright logo" />
          <p><strong>Rackwright</strong> - the VCV Rack module skin editor</p>
          <p>© 2026 Andy Deighton of Ljomi Systems Ltd.</p>
          <p><a href="https://buymeacoffee.com/ljomi" target="_blank" rel="noopener noreferrer">☕ Buy me a coffee ☕</a></p>
        </div>
        <footer>
          <span className="grow" />
          <button onClick={onClose} autoFocus>OK</button>
        </footer>
      </div>
    </div>
  );
}
