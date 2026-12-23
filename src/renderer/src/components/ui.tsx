import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'default' | 'primary' | 'ghost' | 'danger';
  size?: 'small' | 'medium' | 'large';
  icon?: IconName;
};

export function Button({ variant = 'default', size = 'medium', icon, className = '', children, ...rest }: ButtonProps) {
  const classes = ['btn', variant !== 'default' && `is-${variant === 'danger' ? 'ghost is-danger' : variant}`, size !== 'medium' && `is-${size}`, className]
    .filter(Boolean)
    .join(' ');
  return (
    <button type="button" className={classes} {...rest}>
      {icon && <Icon name={icon} size={size === 'small' ? 14 : 16} />}
      {children}
    </button>
  );
}

export function IconButton({
  icon,
  label,
  danger,
  ...rest
}: { icon: IconName; label: string; danger?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={`icon-btn ${danger ? 'is-danger' : ''}`} title={label} aria-label={label} {...rest}>
      <Icon name={icon} />
    </button>
  );
}

export function Field({
  label,
  hint,
  warn,
  className = '',
  children,
}: {
  label: string;
  hint?: ReactNode;
  warn?: boolean;
  className?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={`field ${className}`}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {children(id)}
      {hint && <span className={`field-hint ${warn ? 'is-warn' : ''}`}>{hint}</span>}
    </div>
  );
}

export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
  hint,
  warn,
  className,
  disabled,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  hint?: ReactNode;
  warn?: boolean;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <Field label={label} hint={hint} warn={warn} className={className}>
      {(id) => (
        <select id={id} className="select" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  hint,
  className,
  mono,
  type = 'text',
  trailing,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: ReactNode;
  className?: string;
  mono?: boolean;
  type?: 'text' | 'number';
  trailing?: ReactNode;
}) {
  return (
    <Field label={label} hint={hint} className={className}>
      {(id) => (
        <div className="input-with-button">
          <input
            id={id}
            className={`input ${mono ? 'mono' : ''}`}
            type={type}
            value={value}
            placeholder={placeholder}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => onChange(e.target.value)}
          />
          {trailing}
        </div>
      )}
    </Field>
  );
}

export function Toggle({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="check">
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch" aria-hidden="true" />
      <span className="check-text">
        <span>{label}</span>
        {hint && <span className="check-hint">{hint}</span>}
      </span>
    </label>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; icon?: IconName }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="segmented" role="group" aria-label={label}>
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
            {o.icon && <Icon name={o.icon} size={14} />}
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Notice({
  kind = 'info',
  title,
  children,
  action,
}: {
  kind?: 'info' | 'error' | 'warn' | 'accent';
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const role = kind === 'error' ? 'alert' : 'status';
  return (
    <div className={`notice ${kind === 'info' ? '' : `is-${kind}`}`} role={role}>
      <Icon name={kind === 'error' || kind === 'warn' ? 'alert' : 'info'} />
      <div className="notice-body">
        {title && <span className="notice-title">{title}</span>}
        {children && <span className="muted selectable">{children}</span>}
      </div>
      {action}
    </div>
  );
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  narrow,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  narrow?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${narrow ? 'is-narrow' : ''}`}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="modal-inner">
        <div className="modal-head">
          <h2 className="modal-title grow ellipsis">{title}</h2>
          <IconButton icon="x" label="Close" onClick={onClose} />
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </dialog>
  );
}

export function Confirm({
  title,
  body,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      narrow
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Keep</Button>
          <Button
            variant="primary"
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="muted">{body}</p>
    </Modal>
  );
}

export function Thumb({ src, duration, small, icon = 'film' }: { src?: string; duration?: string; small?: boolean; icon?: IconName }) {
  return (
    <div className={`thumb ${small ? 'is-small' : ''}`}>
      {src ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" draggable={false} /> : <Icon name={icon} size={small ? 20 : 28} />}
      {duration && <span className="thumb-time">{duration}</span>}
    </div>
  );
}
