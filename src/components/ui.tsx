import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { useI18n } from '../i18n';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'stage' | 'stage-primary';

export function Button({ variant = 'secondary', icon, iconEnd, block, size, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant; icon?: IconName; iconEnd?: IconName; block?: boolean; size?: 'l' | 'm' | 's';
}) {
  return (
    <button
      type="button"
      className={['btn', `btn-${variant}`, block && 'btn-block', size && `btn-${size}`, className].filter(Boolean).join(' ')}
      {...rest}
    >
      {icon && <Icon name={icon} size={size === 'l' ? 26 : 22} />}
      {children !== undefined && <span className="btn-label">{children}</span>}
      {iconEnd && <Icon name={iconEnd} size={20} />}
    </button>
  );
}

/** Square icon button with an accessible name (and an optional visible caption). */
export function IconButton({ icon, label, caption, pressed, variant = 'stage', size = 48, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: IconName; label: string; caption?: string; pressed?: boolean; variant?: 'stage' | 'light' | 'primary'; size?: number;
}) {
  return (
    <button
      type="button"
      className={['icon-btn', `icon-btn-${variant}`, caption && 'has-caption', pressed && 'is-pressed', className].filter(Boolean).join(' ')}
      aria-label={caption ? undefined : label}
      aria-pressed={pressed}
      title={label}
      style={{ ['--size' as string]: `${size}px` }}
      {...rest}
    >
      <Icon name={icon} size={Math.round(size * 0.5)} filled={icon === 'play'} />
      {caption && <span className="icon-btn-caption">{caption}</span>}
    </button>
  );
}

export function Segmented<T extends string | number>({ label, value, options, onChange, tone = 'light', hideLabel }: {
  label: string; value: T; options: Array<{ value: T; label: string; hint?: string }>; onChange: (v: T) => void; tone?: 'light' | 'stage'; hideLabel?: boolean;
}) {
  const id = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const idx = options.findIndex((o) => o.value === value);
  const move = (d: number) => {
    const n = (idx + d + options.length) % options.length;
    const o = options[n];
    if (o) { onChange(o.value); refs.current[n]?.focus(); }
  };
  return (
    <div className={`segmented segmented-${tone}`}>
      <span id={id} className={hideLabel ? 'visually-hidden' : 'segmented-label'}>{label}</span>
      <div role="radiogroup" aria-labelledby={id} className="segmented-track">
        {options.map((o, i) => (
          <button
            key={String(o.value)}
            ref={(el) => { refs.current[i] = el; }}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            tabIndex={o.value === value ? 0 : -1}
            className="segmented-option num"
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); move(1); }
              if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
            }}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Switch({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="switch-row">
      <div className="switch-text">
        <label htmlFor={id} className="switch-label">{label}</label>
        {hint && <p className="switch-hint" id={id + '-h'}>{hint}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={hint ? id + '-h' : undefined}
        disabled={disabled}
        className="switch"
        onClick={() => onChange(!checked)}
      >
        <span className="switch-thumb" />
      </button>
    </div>
  );
}

export function Notice({ tone = 'info', icon, children, title }: { tone?: 'info' | 'warn' | 'ok' | 'stage'; icon?: IconName; title?: ReactNode; children?: ReactNode }) {
  const ic: IconName = icon ?? (tone === 'warn' ? 'warning' : tone === 'ok' ? 'check' : 'info');
  return (
    <div className={`notice notice-${tone}`} role={tone === 'warn' ? 'note' : undefined}>
      <Icon name={ic} size={22} className="notice-icon" />
      <div className="notice-body">
        {title && <p className="notice-title">{title}</p>}
        {children && <div className="notice-text">{children}</div>}
      </div>
    </div>
  );
}

/** Modal bottom sheet on phones, centred dialog on wide screens. Uses <dialog> for focus trapping and Esc. */
export function Sheet({ open, onClose, title, children, footer, wide, labelledBy }: {
  open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean; labelledBy?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useI18n();
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      try { d.showModal(); } catch { d.setAttribute('open', ''); }
    } else if (!open && d.open) d.close();
  }, [open]);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onCancel = (e: Event) => { e.preventDefault(); onClose(); };
    d.addEventListener('cancel', onCancel);
    return () => d.removeEventListener('cancel', onCancel);
  }, [onClose]);
  return (
    <dialog
      ref={ref}
      className={`sheet ${wide ? 'sheet-wide' : ''}`}
      aria-labelledby={labelledBy ?? id}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
    >
      {open && (
        <div className="sheet-inner">
          <div className="sheet-head">
            <h2 id={id} className="sheet-title">{title}</h2>
            <IconButton icon="close" label={t('close')} variant="light" onClick={onClose} />
          </div>
          <div className="sheet-body">{children}</div>
          {footer && <div className="sheet-foot">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

export function Confirm({ open, title, body, confirmLabel, onConfirm, onCancel, danger }: {
  open: boolean; title: string; body?: string; confirmLabel: string; onConfirm: () => void; onCancel: () => void; danger?: boolean;
}) {
  const { t } = useI18n();
  return (
    <Sheet
      open={open}
      onClose={onCancel}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>{t('cancel')}</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>{confirmLabel}</Button>
        </>
      }
    >
      {body && <p>{body}</p>}
    </Sheet>
  );
}

export function TopBar({ title, onBack, right, tone = 'light' }: { title: ReactNode; onBack?: () => void; right?: ReactNode; tone?: 'light' | 'stage' }) {
  const { t } = useI18n();
  return (
    <header className={`topbar topbar-${tone}${onBack ? '' : ' topbar-root'}`}>
      {onBack ? <IconButton icon="back" label={t('back')} variant={tone === 'stage' ? 'stage' : 'light'} onClick={onBack} /> : null}
      <h1 className="topbar-title" tabIndex={-1} data-autofocus>{title}</h1>
      <div className="topbar-right">{right}</div>
    </header>
  );
}

export function ProgressRing({ value, size = 168, label, children }: { value: number | null; size?: number; label: string; children?: ReactNode }) {
  const r = size / 2 - 10;
  const c = 2 * Math.PI * r;
  const v = value === null ? 0.18 : Math.max(0, Math.min(1, value));
  return (
    <div className={`ring ${value === null ? 'ring-indeterminate' : ''}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="progressbar" aria-label={label}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={value === null ? undefined : Math.round(v * 100)}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth="8" />
        <circle
          className="ring-arc"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--jade)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${c * v} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="ring-center">{children}</div>
    </div>
  );
}
