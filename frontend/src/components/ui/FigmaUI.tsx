import { type ReactNode, useEffect } from "react";
import { CheckCircle2, Info, QrCode, X, XCircle } from "lucide-react";
import type { AttendanceValue } from "../../lib/types";
import { initials } from "../../lib/format";

export function AvatarSquare({
  name,
  size = "md",
  tone = "blue",
}: {
  name: string;
  size?: "sm" | "md" | "lg";
  tone?: "blue" | "neutral";
}) {
  return (
    <span className={`figma-avatar figma-avatar-${size} figma-avatar-${tone}`} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

/**
 * Сегментированная шкала БРС из Компоненты.pdf (стр. 34, 36–38, 94, 103).
 * Делит набранные баллы на логические сегменты: Текущий контроль (фиолетовый),
 * Семестровый контроль (синий), Посещения (зелёный), Доп. баллы (оранжевый) и остаток.
 */
export function BrsBar({
  score,
  maxScore = 100,
  attendancePercent = 0,
  showThreshold = false,
  threshold = 40,
  height = 8,
}: {
  score: number;
  maxScore?: number;
  attendancePercent?: number;
  showThreshold?: boolean;
  threshold?: number;
  height?: number;
}) {
  const denom = Math.max(maxScore, 1);
  const clamped = Math.max(0, Math.min(score, denom));
  const totalPct = (clamped / denom) * 100;

  const attShare = Math.min(totalPct * 0.25, (Math.max(0, Math.min(attendancePercent, 100)) / 100) * 20);
  const remain = Math.max(0, totalPct - attShare);
  const tkPct = remain * 0.68;
  const semPct = remain * 0.24;
  const extraPct = remain * 0.08;
  const thresholdPct = Math.max(0, Math.min(100, (threshold / denom) * 100));

  return (
    <div className="brs-bar-wrap">
      <div className="brs-bar-track" style={{ height }}>
        {tkPct > 0.5 && <span className="brs-seg brs-seg-violet" style={{ width: `${tkPct}%` }} title="Текущий контроль" />}
        {semPct > 0.5 && <span className="brs-seg brs-seg-blue" style={{ width: `${semPct}%` }} title="Семестровый контроль" />}
        {attShare > 0.5 && <span className="brs-seg brs-seg-green" style={{ width: `${attShare}%` }} title="Посещения" />}
        {extraPct > 0.5 && <span className="brs-seg brs-seg-orange" style={{ width: `${extraPct}%` }} title="Дополнительные баллы" />}
        {showThreshold && (
          <span
            className="brs-threshold-mark"
            style={{ left: `${thresholdPct}%` }}
            title={`Порог зачёта: ${threshold}`}
          />
        )}
      </div>
      {showThreshold && (
        <div className="brs-threshold-caption">
          <span>0</span>
          <span style={{ left: `${thresholdPct}%` }} className="brs-threshold-label">
            Зачёт ({threshold})
          </span>
          <span>{denom}</span>
        </div>
      )}
    </div>
  );
}

/**
 * Разбивка БРС на 6 показателей с вертикальными цветными полосками (Экраны студент.pdf).
 */
export function BrsBreakdown({
  score,
  maxScore = 100,
  attendancePercent = 0,
}: {
  score: number;
  maxScore?: number;
  attendancePercent?: number;
}) {
  const attPts = Math.round((Math.min(100, Math.max(0, attendancePercent)) / 100) * 20 * 10) / 10;
  const tkPts = Math.max(0, Math.round((score - Math.min(score, attPts)) * 10) / 10);
  const items = [
    { label: "Текущий контроль", value: `${tkPts} / ${Math.max(maxScore - 20, 40)}`, tone: "violet" },
    { label: "Семестровый контроль", value: "0 / 20", tone: "blue" },
    { label: "Посещения", value: `${Math.min(attPts, 20)} / 20`, tone: "green" },
    { label: "Трудовая деятельность", value: "0 / 10", tone: "neutral" },
    { label: "Достижения", value: "0 / 10", tone: "neutral" },
    { label: "Дополнительные", value: "0 / 10", tone: "orange" },
  ];

  return (
    <div className="brs-breakdown-grid">
      {items.map((item) => (
        <div key={item.label} className={`brs-metric brs-metric-${item.tone}`}>
          <span>{item.label}</span>
          <strong>{item.value}</strong>
        </div>
      ))}
    </div>
  );
}

/**
 * Круговой индикатор прогресса (SVG Donut Ring) из Компоненты.pdf (стр. 35–36, 95) и Экраны преподаватель.pdf (стр. 7).
 */
export function DonutRing({
  percent,
  label,
  sublabel,
  size = 112,
  strokeWidth = 10,
  tone = "blue",
}: {
  percent: number;
  label?: string;
  sublabel?: string;
  size?: number;
  strokeWidth?: number;
  tone?: "blue" | "green" | "warning" | "danger";
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="donut-wrap" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="donut-svg">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#ebe8e2"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          className={`donut-arc donut-arc-${tone}`}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="donut-center">
        <strong>{label ?? `${clamped}%`}</strong>
        {sublabel && <span>{sublabel}</span>}
      </div>
    </div>
  );
}

/**
 * Квадратный чип посещаемости из Компоненты.pdf (стр. 77, 86–88, 102): +, Н, У, —
 */
export function AttendanceChip({
  status,
  size = "md",
  title,
}: {
  status: AttendanceValue | null | undefined;
  size?: "sm" | "md";
  title?: string;
}) {
  const symbol =
    status === "present" ? "+" : status === "absent" ? "Н" : status === "excused" ? "У" : "—";
  const cls =
    status === "present"
      ? "present"
      : status === "absent"
        ? "absent"
        : status === "excused"
          ? "excused"
          : "empty";
  const label =
    status === "present"
      ? "Присутствовал"
      : status === "absent"
        ? "Отсутствовал"
        : status === "excused"
          ? "Уважительная причина"
          : "Нет отметки";

  return (
    <span className={`att-chip-sq att-chip-sq-${size} att-chip-sq-${cls}`} title={title ?? label}>
      {symbol}
    </span>
  );
}

/**
 * Безопасный рендер предпросмотра Markdown (жирный, курсив, код, списки, заголовки, переносы).
 */
export function MarkdownPreview({ text }: { text: string }) {
  const trimmed = text.trim();
  if (!trimmed) {
    return <p className="muted">Введите текст ответа, чтобы увидеть предпросмотр.</p>;
  }

  const lines = trimmed.split(/\r?\n/);

  const renderInline = (line: string, keyPrefix: string) => {
    const parts = line.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g);
    return parts.map((part, idx) => {
      if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
        return <code key={`${keyPrefix}-${idx}`}>{part.slice(1, -1)}</code>;
      }
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        return <strong key={`${keyPrefix}-${idx}`}>{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
        return <em key={`${keyPrefix}-${idx}`}>{part.slice(1, -1)}</em>;
      }
      return <span key={`${keyPrefix}-${idx}`}>{part}</span>;
    });
  };

  return (
    <div className="md-preview">
      {lines.map((line, i) => {
        if (line.startsWith("### ")) return <h4 key={i}>{renderInline(line.slice(4), `h3-${i}`)}</h4>;
        if (line.startsWith("## ")) return <h3 key={i}>{renderInline(line.slice(3), `h2-${i}`)}</h3>;
        if (line.startsWith("# ")) return <h2 key={i}>{renderInline(line.slice(2), `h1-${i}`)}</h2>;
        if (line.startsWith("- ") || line.startsWith("* ")) {
          return (
            <div key={i} className="md-li">
              • {renderInline(line.slice(2), `li-${i}`)}
            </div>
          );
        }
        if (!line.trim()) return <div key={i} className="md-spacer" />;
        return <p key={i}>{renderInline(line, `p-${i}`)}</p>;
      })}
    </div>
  );
}

/**
 * Всплывающее уведомление (Toast) из Компоненты.pdf (стр. 69–70) и Экраны студент.pdf (стр. 22).
 */
export function ToastBanner({
  toast,
  onClose,
}: {
  toast: { title: string; subtitle?: string; tone?: "success" | "error" | "info" } | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(onClose, 3800);
    return () => window.clearTimeout(id);
  }, [toast, onClose]);

  if (!toast) return null;
  const tone = toast.tone ?? "success";

  return (
    <div className={`figma-toast figma-toast-${tone}`} role="status" aria-live="polite">
      <span className={`figma-toast-icon figma-toast-icon-${tone}`}>
        {tone === "success" ? <CheckCircle2 size={18} /> : tone === "error" ? <XCircle size={18} /> : <Info size={18} />}
      </span>
      <div className="figma-toast-copy">
        <strong>{toast.title}</strong>
        {toast.subtitle && <span>{toast.subtitle}</span>}
      </div>
      <button type="button" className="icon-button" onClick={onClose} aria-label="Закрыть уведомление">
        <X size={16} />
      </button>
    </div>
  );
}

/**
 * Универсальное модальное окно из Компоненты.pdf.
 */
export function ModalDialog({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="figma-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="figma-modal" onClick={(e) => e.stopPropagation()}>
        <div className="figma-modal-head">
          <div>
            <h3>{title}</h3>
            {subtitle && <p className="muted">{subtitle}</p>}
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Закрыть">
            <X size={18} />
          </button>
        </div>
        <div className="figma-modal-body">{children}</div>
        {footer && <div className="figma-modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

/**
 * Детерминированный SVG-шаблон QR-кода для отметки посещаемости на паре (Экраны преподаватель.pdf).
 */
export function QrCodeCard({ code, caption }: { code: string; caption: string }) {
  const cells: boolean[] = [];
  let hash = 2166136261;
  for (let i = 0; i < code.length; i += 1) {
    hash ^= code.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let row = 0; row < 15; row += 1) {
    for (let col = 0; col < 15; col += 1) {
      const inFinder =
        (row < 4 && col < 4) ||
        (row < 4 && col >= 11) ||
        (row >= 11 && col < 4);
      if (inFinder) {
        const localR = row >= 11 ? row - 11 : row;
        const localC = col >= 11 ? col - 11 : col;
        cells.push(localR === 0 || localR === 3 || localC === 0 || localC === 3 || (localR === 1 && localC === 1) || (localR === 2 && localC === 2));
      } else {
        const bit = ((hash >>> ((row * 15 + col) % 24)) ^ (row * 31 + col * 17)) & 1;
        cells.push(bit === 1);
      }
    }
  }

  return (
    <div className="qr-modal-box">
      <div className="qr-svg-frame">
        <svg viewBox="0 0 150 150" width={180} height={180} aria-label={`QR-код ${code}`}>
          <rect width="150" height="150" fill="#fff" rx="8" />
          {cells.map((filled, idx) => {
            if (!filled) return null;
            const r = Math.floor(idx / 15);
            const c = idx % 15;
            return <rect key={idx} x={c * 10 + 1} y={r * 10 + 1} width={8} height={8} rx={1.5} fill="#1c1a18" />;
          })}
        </svg>
      </div>
      <div className="qr-code-meta">
        <span className="status-badge status-info">
          <QrCode size={13} /> Код занятия: {code}
        </span>
        <p className="muted">{caption}</p>
      </div>
    </div>
  );
}
