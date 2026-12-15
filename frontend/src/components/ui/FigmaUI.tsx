import { type ReactNode, useEffect, useState } from "react";
import { CheckCircle2, Info, Plus, X, XCircle } from "lucide-react";
import type { AttendanceValue, AcademicMeta, BrsSegment, Attachment, StudyMaterial } from "../../lib/types";
import { downloadProtectedFile } from "../../lib/api";
import { Download, FileText, Folder, ChevronRight } from "lucide-react";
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
export function AcademicTags({data,yearOnly=false}:{data:AcademicMeta;yearOnly?:boolean}) {return <span className="academic-tags">{data.assessment_type&&<span className="status-badge status-violet">{data.assessment_type}</span>}{data.semester_index&&data.semester_count&&<span className="status-badge status-neutral">{data.semester_index} из {data.semester_count}</span>}{data.academic_year&&<small>{data.academic_year}{!yearOnly&&data.semester?` · ${data.semester} семестр`:""}</small>}</span>}
export function BrsBar({ score, maxScore = 100, showThreshold = false, threshold = 40, height = 8, segments }: {score:number;maxScore?:number;attendancePercent?:number;showThreshold?:boolean;threshold?:number;height?:number;segments?:BrsSegment[]}) {
  const values=segments?.length?segments:[{key:"current",tone:"violet",score}];
  return <div className="brs-bar-wrap"><div className="brs-bar-track" style={{height}} role="progressbar" aria-label="БРС" aria-valuemin={0} aria-valuemax={Math.max(maxScore,1)} aria-valuenow={Math.max(0,Math.min(score,maxScore))}>{values.filter(s=>s.score>0).map(s=><span key={s.key} className={`brs-seg brs-seg-${s.tone}`} style={{width:`${maxScore>0?Math.min(100,s.score/maxScore*100):0}%`}}/>)}{showThreshold&&maxScore>=threshold&&<span className="brs-threshold-mark" style={{left:`${threshold/maxScore*100}%`}}/>}</div></div>;
}
export function BrsBreakdown({ score, maxScore = 100, segments }: {score:number;maxScore?:number;attendancePercent?:number;segments?:BrsSegment[]}) {return <div className="brs-breakdown-grid">{(segments??[{key:"current",label:"Учебные работы",tone:"violet",score,max_score:maxScore}]).map(s=><div key={s.key} className={`brs-metric brs-metric-${s.tone}`}><span>{s.label}</span><strong>{s.score} из {s.max_score}</strong></div>)}</div>}
export function AttachmentRow({file}:{file:Attachment}) {return <div className="file-selected"><span className="kit-icon"><FileText size={20}/></span><div><strong>{file.name}</strong><small>{file.name.split(".").pop()?.toUpperCase()}{file.size_bytes!=null?` · ${(file.size_bytes/1048576).toLocaleString("ru-RU",{maximumFractionDigits:2})} МБ`:""}</small></div><button className="icon-button" type="button" title="Скачать файл" aria-label={`Скачать ${file.name}`} onClick={()=>downloadProtectedFile(file.url,file.name)}><Download size={16}/></button></div>}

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
  contrast=false,
}: {
  status: AttendanceValue | null | undefined;
  contrast?: boolean;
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
    <span className={`att-chip-sq att-chip-sq-${size} att-chip-sq-${cls}${contrast?" att-chip-contrast":""}`} title={title ?? label} role="img" aria-label={title ?? label}>
      {status === "present" ? <Plus aria-hidden="true" className="att-chip-plus" strokeWidth={1.5} /> : symbol}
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

export function MaterialCategories({materials}:{materials:StudyMaterial[]}) {
 const [open,setOpen]=useState<string|null>(null);
 const groups=new Map<string,StudyMaterial[]>();for(const m of materials){const key=m.category??"Материалы";groups.set(key,[...(groups.get(key)??[]),m]);}
 return <div className="stack-list">{Array.from(groups).map(([category,items])=><div key={category}><button type="button" className="kit-item material-category" onClick={()=>setOpen(open===category?null:category)} aria-expanded={open===category}><span className="kit-icon"><Folder size={20}/></span><strong>{category}</strong><ChevronRight size={16}/></button>{open===category&&items.map(m=><div className="list-row" key={m.id}><div className="list-row-main"><strong>{m.title}</strong><small>{m.description}</small></div>{m.file_url&&<button type="button" className="icon-button" aria-label="Скачать" onClick={()=>downloadProtectedFile(m.file_url!,m.file_name??undefined)}><Download size={16}/></button>}{m.external_url&&<a href={m.external_url} target="_blank" rel="noreferrer" className="kit-link">Открыть</a>}</div>)}</div>)}</div>;
}
