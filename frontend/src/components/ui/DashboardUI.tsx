import { compactRoom } from "../../lib/format";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, type LucideIcon } from "lucide-react";
import { formatShortDate, formatTime, formatShortFio, lessonTone, quantity } from "../../lib/format";
import { AttendanceChip, AcademicTags, BrsBar } from "./FigmaUI";
import type { ScheduleItem, StudentDiscipline } from "../../lib/types";

export function Widget({ title, icon: Icon, action, footer, children, className = "" }: { title: string; icon: LucideIcon; action?: ReactNode; footer?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`kit-widget ${className}`}>
    <header className="kit-widget-header"><span className="kit-icon"><Icon size={20} /></span><h2>{title}</h2>{action}</header>
    <div className="kit-widget-content">{children}</div>
    {footer && <footer className="kit-widget-footer">{footer}</footer>}
  </section>;
}
export function WidgetLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link className="kit-link" to={to}>{children}<ArrowUpRight size={16}/></Link>;
}
export function Empty({ children }: { children: ReactNode }) { return <div className="kit-empty">{children}</div>; }
export function ScheduleCard({lesson,to,current=false,teacher=false}:{lesson:Pick<ScheduleItem,"starts_at"|"ends_at"|"pair_number"|"lesson_type"|"room"|"teacher_name"|"attendance_status"|"discipline_name"|"group_name">;to:string;current?:boolean;teacher?:boolean}) {
  return <Link to={to} className="kit-schedule"><div className="kit-row-between"><span>{lesson.pair_number?`${lesson.pair_number} пара`:formatShortDate(lesson.starts_at)}</span><span className="muted">{formatTime(lesson.starts_at)}{lesson.ends_at?`–${formatTime(lesson.ends_at)}`:""}</span></div><div className={`kit-item ${current?"kit-selected":""}`}><div className="kit-row-between"><strong>{lesson.discipline_name}</strong>{!teacher&&<span className="desktop-only"><AttendanceChip status={lesson.attendance_status} size="sm"/></span>}</div><div className="kit-row-between"><span className="kit-inline">{lesson.lesson_type&&<span className={`status-badge lesson-type status-${current?"info":lessonTone(lesson.lesson_type)}`}>{lesson.lesson_type}</span>}{compactRoom(lesson.room)&&<small className="kit-room"><span className="desktop-only">Ауд. </span>{compactRoom(lesson.room)}</small>}</span><small>{teacher?lesson.group_name:formatShortFio(lesson.teacher_name??"")}</small></div></div></Link>;
}
export function DataRow({ icon: Icon, title, subtitle, aside, tone = "blue", selected = false }: { icon: LucideIcon; title: string; subtitle?: string | null; aside?: ReactNode; tone?: string; selected?: boolean }) {
  return <div className={`kit-item kit-data-row${selected ? " kit-selected" : ""}`}><span className={`kit-icon icon-${tone}`}><Icon size={20}/></span><div className="kit-copy"><strong>{title}</strong>{subtitle && <small>{subtitle}</small>}</div>{aside && <div className="kit-aside">{aside}</div>}</div>;
}
export function isCurrentLesson(startsAt: string, endsAt?:string|null) { const start = new Date(startsAt).getTime(); const now = Date.now(); return !!endsAt && start <= now && now < new Date(endsAt).getTime(); }

export function DisciplineCard({data:d}:{data:StudentDiscipline}){const target=d.brs?.threshold;return <Link className="kit-item kit-discipline" to={`/student/disciplines/${d.id}`}><AcademicTags data={d} yearOnly/><div className="kit-row-between"><strong>{d.name}</strong><ArrowUpRight size={16}/></div><small>{d.department}</small><div className="kit-row-between kit-progress-label"><small>БРС</small><small>{d.score_total} из {d.score_max}</small></div><BrsBar score={d.score_total} maxScore={d.score_max} segments={d.brs?.segments}/>{target!=null&&<small className="kit-grade-threshold">{d.score_total>=target?(d.assessment_type==="Зачёт"?"Зачтено":"Порог достигнут"):`До следующей оценки: ${quantity(Math.max(0,target-d.score_total),"балл","балла","баллов")}`}</small>}</Link>;}
