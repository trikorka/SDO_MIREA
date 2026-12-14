import { AlertCircle, CheckCircle2, LoaderCircle } from "lucide-react";

export function LoadingState({ label = "Загружаем данные…" }: { label?: string }) {
  return <div className="state-box"><LoaderCircle className="spin" size={20} /><span>{label}</span></div>;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="state-box state-error">
      <AlertCircle size={20} />
      <span>{message}</span>
      {onRetry && <button className="button button-quiet button-small" onClick={onRetry}>Повторить</button>}
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="empty-state">
      <div className="empty-state-icon"><CheckCircle2 size={20} /></div>
      <strong>{title}</strong>
      {description && <span>{description}</span>}
    </div>
  );
}
