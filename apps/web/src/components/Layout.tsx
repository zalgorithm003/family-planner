import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useI18n, type DictKey } from '../i18n';
import { usePrefs, setPrefs } from '../state/session';
import { SleepOverlay } from './SleepOverlay';

const NAV: { to: string; key: DictKey; icon: string }[] = [
  { to: '/', key: 'nav.dashboard', icon: '🏠' },
  { to: '/planner', key: 'nav.planner', icon: '📋' },
  { to: '/calendar', key: 'nav.calendar', icon: '📅' },
  { to: '/reports', key: 'nav.reports', icon: '📊' },
  { to: '/rewards', key: 'nav.rewards', icon: '🎁' },
  { to: '/admin', key: 'nav.admin', icon: '🔐' },
  { to: '/settings', key: 'nav.settings', icon: '⚙️' },
];

export function Layout() {
  const { t } = useI18n();
  const { lang } = usePrefs();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let startY = 0;
    let lastY = 0;
    let startX = 0;
    let dragging = false;
    let target: Element | null = null;

    const onPointerDown = (event: PointerEvent) => {
      const origin = event.target;
      if (
        event.pointerType !== 'mouse' ||
        event.button !== 0 ||
        !(origin instanceof Element) ||
        origin.closest('button, a, input, select, textarea, [contenteditable="true"], .drag-handle')
      )
        return;

      target = origin;
      startY = lastY = event.clientY;
      startX = event.clientX;
      dragging = false;
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!target || event.buttons !== 1) return;
      const totalY = startY - event.clientY;
      if (!dragging && Math.abs(totalY) < 6) return;
      if (!dragging && Math.abs(totalY) < Math.abs(startX - event.clientX)) return;

      dragging = true;
      event.preventDefault();
      let remaining = lastY - event.clientY;
      lastY = event.clientY;
      let element: Element | null = target;

      while (element && remaining !== 0) {
        if (element instanceof HTMLElement) {
          const overflowY = getComputedStyle(element).overflowY;
          if (
            element.scrollHeight > element.clientHeight &&
            (overflowY === 'auto' || overflowY === 'scroll')
          ) {
            const previous = element.scrollTop;
            element.scrollTop += remaining;
            remaining -= element.scrollTop - previous;
          }
        }
        element = element.parentElement;
      }

      if (remaining !== 0) window.scrollBy(0, remaining);
    };

    const onPointerUp = () => {
      target = null;
      dragging = false;
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('pointermove', onPointerMove, { passive: false });
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerUp);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  return (
    <div className="shell">
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="brand">
          <span>🗓️</span>
          <span>{t('app.name')}</span>
        </div>
        <nav className="stack" style={{ gap: 4 }}>
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === '/'}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              onClick={() => setOpen(false)}
            >
              <span className="nav-icon" aria-hidden="true">
                {n.icon}
              </span>
              {t(n.key)}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="seg" role="group" aria-label={t('set.language')}>
            <button aria-pressed={lang === 'ar'} onClick={() => setPrefs({ lang: 'ar' })}>
              AR
            </button>
            <button aria-pressed={lang === 'de'} onClick={() => setPrefs({ lang: 'de' })}>
              DE
            </button>
          </div>
        </div>
      </aside>
      <main className="main">
        <div className="topbar">
          <button className="btn icon" onClick={() => setOpen(true)} aria-label="menu">
            ☰
          </button>
          <strong>{t('app.name')}</strong>
        </div>
        <Outlet />
      </main>
      <SleepOverlay />
    </div>
  );
}
