import { useEffect, useId, useRef, type ReactNode } from 'react';
import type { ProfileDTO } from '@planner/shared';
import { useI18n } from '../i18n';

/* -------------------------------- Modal -------------------------------- */
export function Modal({
  title,
  onClose,
  children,
  actions,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  actions?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-box" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref}>
        <h2 id={titleId}>{title}</h2>
        {children}
        {actions && <div className="modal-actions">{actions}</div>}
      </div>
    </div>
  );
}

export function ConfirmModal({
  message,
  confirmLabel,
  danger,
  onConfirm,
  onClose,
}: {
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <Modal
      title={t('common.confirm')}
      onClose={onClose}
      actions={
        <>
          <button className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            className={`btn ${danger ? 'danger' : 'primary'}`}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p>{message}</p>
    </Modal>
  );
}

/* ---------------------------- Progress ring ---------------------------- */
export function ProgressRing({
  pct,
  size = 84,
  stroke = 9,
  label,
}: {
  pct: number;
  size?: number;
  stroke?: number;
  label?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={`${pct}%`}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--c, var(--accent))"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          style={{ transition: 'stroke-dashoffset 600ms ease' }}
        />
      </svg>
      <span className="ring-label" style={{ fontSize: size * 0.24 }}>
        {label ?? `${pct}%`}
      </span>
    </div>
  );
}

/* -------------------------------- Avatar -------------------------------- */
export function Avatar({
  profile,
  size = 44,
}: {
  profile: Pick<ProfileDTO, 'icon' | 'avatar' | 'theme'>;
  size?: number;
}) {
  return (
    <span
      className="avatar"
      data-color={profile.theme}
      style={{ width: size, height: size, fontSize: size * 0.5 }}
    >
      {profile.avatar ? <img src={profile.avatar} alt="" /> : profile.icon}
    </span>
  );
}

/* -------------------------------- Check -------------------------------- */
export function Check({
  on,
  onClick,
  label,
  small,
  disabled,
}: {
  on: boolean;
  onClick: () => void;
  label: string;
  small?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={`check ${on ? 'on' : ''} ${small ? 'sm' : ''}`}
      onClick={onClick}
      aria-pressed={on}
      aria-label={label}
      disabled={disabled}
    >
      ✓
    </button>
  );
}

/* --------------------------- form conveniences --------------------------- */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="switch">
      <span>
        {label}
        {hint && <small style={{ display: 'block' }}>{hint}</small>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

export function Loading() {
  const { t } = useI18n();
  return <div className="skeleton" role="status" aria-label={t('common.loading')} />;
}
