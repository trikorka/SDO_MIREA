import { useState } from "react";
import { ArrowLeft, ChartNoAxesColumn, CalendarCheck, ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { AttendanceChip } from "./FigmaUI";
import { formatNumericDayMonth, formatShortFio, getAttendanceLabel, quantity } from "../../lib/format";
import type { StudentDisciplineSummary, StudentAttendanceMatrix } from "../../lib/types";

function JournalTable({ matrix, lessons, mobile }: { matrix: StudentAttendanceMatrix; lessons: StudentAttendanceMatrix["lessons"]; mobile: boolean }) {
  return <div className={`group-journal-table-wrap${mobile ? " group-journal-mobile-table" : " group-journal-desktop-table"}`}>
    <table className="group-journal-table" aria-label="История занятий группы">
      <colgroup><col className="journal-name-col" />{lessons.map(lesson => <col key={lesson.id} />)}</colgroup>
      <thead><tr><th scope="col">Студент</th>{lessons.map(lesson => <th scope="col" key={lesson.id} title={lesson.topic}>
        <div className="journal-lesson-heading">
          {!mobile && <span className={`journal-type journal-type-${lesson.lesson_type === "ЛК" ? "lecture" : lesson.lesson_type === "ЛР" ? "lab" : "practice"}`}>{lesson.lesson_type || "—"}</span>}
          <span>{formatNumericDayMonth(lesson.starts_at)}</span>
          {mobile && <span>{lesson.pair_number != null ? `${lesson.pair_number}-я` : "—"}</span>}
        </div>
      </th>)}</tr></thead>
      <tbody>{matrix.students.map(student => <tr key={student.student_id} className={student.is_current_user ? "matrix-row-current" : undefined}>
        <th scope="row" title={student.full_name}>{formatShortFio(student.full_name)}{student.is_current_user ? " (вы)" : ""}</th>
        {lessons.map(lesson => <td key={lesson.id}><AttendanceChip size="sm" contrast={!mobile&&student.is_current_user} status={student.marks[String(lesson.id)]} title={`${formatNumericDayMonth(lesson.starts_at)} — ${getAttendanceLabel(student.marks[String(lesson.id)] ?? "")}`} /></td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

export function GroupAttendance({ data }: { data: StudentDisciplineSummary }) {
  const [offset, setOffset] = useState(0);
  const matrix = data.attendance_matrix;
  const count = matrix?.lessons.length ?? 0;
  const pageCount = Math.max(1, Math.ceil(count / 4));
  const page = Math.max(0, pageCount - 1 - offset);
  const lessons = matrix?.lessons.slice(page * 4, page * 4 + 4) ?? [];
  const own = matrix?.students.find(student => student.is_current_user);
  const a = data.attendance;
  const group = matrix?.group_name;
  return <div className="student-group-attendance">
    <div className="journal-mobile-heading mobile-only"><Link to="/student/attendance"><ArrowLeft size={18}/> Ко всем посещениям</Link><h1>Посещаемость</h1></div>
    <div className="journal-stat-column">
      <section className="card journal-stat-card" data-node-id="452:24120">
        <div className="card-header"><div className="card-heading"><span className="card-icon"><ChartNoAxesColumn size={20} className="desktop-only"/><CalendarCheck size={20} className="mobile-only"/></span><h2><span className="desktop-only">Посещаемость</span><span className="mobile-only">Моя статистика</span></h2></div><span className="card-badge mobile-only">{a.percent}%</span></div>
        <div className="journal-stat-total"><strong>{a.present}</strong><span>из {a.total_lessons} занятий</span></div>
        <p className="journal-percent desktop-only">{a.percent}% посещено</p>
        <p className="journal-mobile-caption mobile-only">{data.discipline.name} · {a.total_lessons === 0 ? "Нет отметок" : a.absent === 0 && !a.excused ? "Без пропусков" : `Пропущено: ${a.absent}`}</p>
        <div className="stats-list journal-stats-list desktop-only">
          {[["Проведено занятий",a.total_lessons],["Посещено",a.present],["Пропущено",a.absent],["По уважительной причине",a.excused ?? 0]].map(([label,value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}
        </div>
      </section>
      <section className="card journal-semester-card desktop-only" data-node-id="452:24121">
        <div className="card-header"><div className="card-heading"><span className="card-icon"><CalendarCheck size={20}/></span><h2>Отметки за семестр</h2></div></div>
        {count === 0 && <p className="journal-marks-empty">За этот семестр пока нет отметок</p>}
        {count > 0 && <div className="att-chip-grid">{matrix?.lessons.map(lesson => <AttendanceChip key={lesson.id} status={own?.marks[String(lesson.id)]} title={`${formatNumericDayMonth(lesson.starts_at)} — ${getAttendanceLabel(own?.marks[String(lesson.id)] ?? "")}`} />)}</div>}
        <div className="att-legend"><span className="att-legend-item"><AttendanceChip status="present"/>Присутствовал</span><span className="att-legend-item"><AttendanceChip status="absent"/>Пропуск</span><span className="att-legend-item"><AttendanceChip status="excused"/>Уважительная причина</span></div>
      </section>
    </div>
    <section className="card journal-history-card" data-node-id="452:24123">
      <div className="card-header"><div className="card-heading"><span className="card-icon"><CalendarCheck size={20}/></span><h2>История занятий</h2></div>{group && <span className="card-badge mobile-only">{group}</span>}</div>
      {matrix && <div className="journal-group-meta desktop-only"><span>Группа</span>{group && <span className="journal-group-tag">{group}</span>}<small>{quantity(matrix.students.length,"студент","студента","студентов")} · {quantity(count,"занятие","занятия","занятий")}</small></div>}
      {matrix && count > 0 ? <>
        <div className="desktop-only"><JournalTable matrix={matrix} lessons={matrix.lessons} mobile={false}/></div>
        <div className="journal-mobile-content mobile-only">
          <div className="journal-pager"><button type="button" className="icon-button" disabled={page === 0} onClick={() => setOffset(value => value + 1)} aria-label="Предыдущие занятия"><ChevronLeft size={24}/></button><span aria-live="polite">Занятия {page * 4 + 1}–{Math.min(count, page * 4 + 4)} из {count}</span><button type="button" className="icon-button" disabled={page === pageCount - 1} onClick={() => setOffset(value => Math.max(0,value - 1))} aria-label="Следующие занятия"><ChevronRight size={24}/></button></div>
          <JournalTable matrix={matrix} lessons={lessons} mobile={true}/>
        </div>
      </> : <div className="empty-state"><strong>В журнале пока нет проведённых занятий</strong></div>}
    </section>
  </div>;
}
