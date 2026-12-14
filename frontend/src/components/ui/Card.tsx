import type { ReactNode } from "react";

export function Card({
  title,
  icon,
  badge,
  action,
  className = "",
  children,
}: {
  title: string;
  icon?: ReactNode;
  badge?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`card ${className}`}>
      <div className="card-header">
        <div className="card-heading">
          {icon && <span className="card-icon">{icon}</span>}
          <h2>{title}</h2>
          {badge && <span className="card-badge">{badge}</span>}
        </div>
        {action && <div className="card-action">{action}</div>}
      </div>
      <div className="card-content">{children}</div>
    </section>
  );
}
