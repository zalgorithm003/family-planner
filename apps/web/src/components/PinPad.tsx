import { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { play } from '../lib/sound';

export function PinPad({
  onSubmit,
  error,
  maxLength = 8,
}: {
  onSubmit: (pin: string) => Promise<boolean> | boolean;
  error?: string;
  maxLength?: number;
}) {
  const { t } = useI18n();
  const [pin, setPin] = useState('');
  const [failed, setFailed] = useState(false);

  const submit = useCallback(
    async (value: string) => {
      if (value.length < 4) return;
      const ok = await onSubmit(value);
      if (!ok) {
        setFailed(true);
        play('error');
      }
      setPin('');
    },
    [onSubmit],
  );

  const press = useCallback(
    (key: string) => {
      setFailed(false);
      if (key === 'C') setPin('');
      else if (key === '⌫') setPin((p) => p.slice(0, -1));
      else if (key === '✓') void submit(pin);
      else setPin((p) => (p.length < maxLength ? p + key : p));
    },
    [pin, submit, maxLength],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('⌫');
      else if (e.key === 'Enter') press('✓');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press]);

  return (
    <div className="pin">
      <div className="pin-dots" aria-hidden="true">
        {Array.from({ length: Math.max(4, pin.length) }, (_, i) => (
          <div key={i} className={`pin-dot ${i < pin.length ? 'on' : ''}`} />
        ))}
      </div>
      <div role="alert" style={{ color: 'var(--danger)', fontWeight: 800, minHeight: 22 }}>
        {failed ? (error ?? t('admin.pinWrong')) : ''}
      </div>
      <div className="keypad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '✓'].map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => press(k)}
            aria-label={k === 'C' ? 'clear' : k === '✓' ? 'submit' : k}
          >
            {k}
          </button>
        ))}
      </div>
    </div>
  );
}
