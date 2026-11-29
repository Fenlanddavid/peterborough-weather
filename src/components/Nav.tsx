import { useRef, useState } from 'react';
import { mainTabs, toolTabs } from '../config/navigation';

interface NavProps {
  active: string;
  onNavigate: (view: string) => void;
}

export function Nav({ active, onNavigate }: NavProps) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const renderTab = (tab: typeof mainTabs[number]) => (
    <button key={tab.id} className={`nav-tab ${active === tab.id ? 'active' : ''}`}
      aria-current={active === tab.id ? 'page' : undefined}
      onClick={() => {
        if (open && toolTabs.includes(tab)) toggle.current?.focus();
        setOpen(false);
        onNavigate(tab.id);
      }}>
      {tab.label}
    </button>
  );
  return (
    <nav className="section-nav" aria-label="Main navigation" onKeyDown={event => {
      if (open && event.key === 'Escape') {
        setOpen(false);
        toggle.current?.focus();
      }
    }}>
      <div className="nav">
        {mainTabs.map(renderTab)}
        <button ref={toggle} className={`nav-tab nav-more ${toolTabs.some(tab => tab.id === active) ? 'active' : ''}`}
          aria-expanded={open} aria-controls="weather-tools" onClick={() => setOpen(!open)}>
          More
        </button>
      </div>
      <div className="nav-tools" id="weather-tools" hidden={!open}>
        {toolTabs.map(renderTab)}
      </div>
    </nav>
  );
}
