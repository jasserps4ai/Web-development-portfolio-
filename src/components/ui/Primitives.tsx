import { useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Clock, Layers } from 'lucide-react';

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackTitle,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 text-slate-400 p-6 ${className}`}
        role="img"
        aria-label={alt}
      >
        <Layers className="w-8 h-8 mb-2 opacity-60" />
        <span className="text-xs font-medium text-center">{fallbackTitle}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function StatusText({
  label,
  tone,
}: {
  label: string;
  tone: 'neutral' | 'positive' | 'warning' | 'danger';
}) {
  const styles = {
    neutral: 'text-slate-300',
    positive: 'text-emerald-300',
    warning: 'text-amber-300',
    danger: 'text-rose-300',
  }[tone];

  const Icon = tone === 'positive' ? CheckCircle2 : tone === 'warning' ? Clock : AlertCircle;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${styles}`}>
      {tone !== 'neutral' && <Icon className="w-3.5 h-3.5 shrink-0" />}
      <span className="capitalize">{label}</span>
    </span>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="py-16 px-6 text-center rounded-2xl border border-white/10 bg-white/[0.02]">
      <h3 className="text-base font-semibold text-white mb-1.5">{title}</h3>
      <p className="text-sm text-slate-400 max-w-md mx-auto mb-5">{description}</p>
      {action}
    </div>
  );
}

export function NoticeBanner({
  message,
  tone,
  onDismiss,
}: {
  message: string;
  tone: 'success' | 'error' | 'info';
  onDismiss?: () => void;
}) {
  if (!message) return null;
  const toneClass =
    tone === 'success'
      ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200'
      : tone === 'error'
        ? 'border-rose-500/25 bg-rose-500/10 text-rose-200'
        : 'border-white/15 bg-white/5 text-slate-200';
  return (
    <div
      className={`flex items-center justify-between gap-4 rounded-xl border px-4 py-3 text-sm animate-enter ${toneClass}`}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      <span>{message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs underline underline-offset-2 opacity-80 hover:opacity-100 whitespace-nowrap shrink-0"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}
