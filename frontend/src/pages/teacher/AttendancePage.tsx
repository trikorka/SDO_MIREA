import { SearchField } from "../../components/ui/SearchField";
import { matchesSearch } from "../../lib/format";
import { useEffect, useRef, useState } from "react";
import { useSearchParams, Navigate, Link } from "react-router-dom";
import { ArrowLeft, CalendarDays } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { useResource } from "../../lib/hooks";
import { formatDate, formatShortFio } from "../../lib/format";
import type { AttendanceValue } from "../../lib/types";
import { AvatarSquare, ToastBanner } from "../../components/ui/FigmaUI";




export function TeacherAttendancePage() {
  const optRes = useResource(() => api.teacher.attendanceOptions(), []);
  const [params] = useSearchParams();
  const [lessonId, setLessonId] = useState<number | null>(Number(params.get("lesson_id")) || null);
  const [students, setStudents] = useState<Array<{ student_id: number; full_name: string; status: AttendanceValue | null }>>([]);
  const [query, setQuery] = useState("");
  const [changed, setChanged] = useState<Record<number, AttendanceValue>>({});
  const [loading, setLoading] = useState(false);
  const [lessonError, setLessonError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const lock=useRef(false);
  const [toast, setToast] = useState<{ title: string; subtitle?: string; tone?: "success" | "error" } | null>(null);

  const lessons = optRes.data?.lessons ?? [];

  useEffect(() => {
    if (lessons.length > 0 && lessonId === null) setLessonId(lessons[0].id);
  }, [lessons, lessonId]);

  useEffect(() => {
    if (!lessonId) return;
    let active = true;
    setLoading(true);
    setStudents([]);
    setQuery("");
    setChanged({});
    setLessonError(null);
    api.teacher.lessonAttendance(lessonId)
      .then(res => {if(active)setStudents(res.students);})
      .catch(err => {if(active)setLessonError(err instanceof Error?err.message:"Ошибка загрузки");})
      .finally(() => {if(active)setLoading(false);});
    return () => {active=false;};
  }, [lessonId]);

  async function save() {
    if (!lessonId || loading || saving || lessonError || lock.current) return;
    if (!students.length || students.some(s=>!s.status)) {
      setToast({title:"Не хватает отметок",subtitle:"Отметьте всех студентов и повторите сохранение.",tone:"error"});
      return;
    }
    const records = Object.entries(changed).map(([id,status])=>({student_id:Number(id),status}));
    if (!records.length) {setToast({title:"Нет изменений",subtitle:"Выберите отметку для студента",tone:"error"});return;}
    lock.current=true;
    setSaving(true);
    try {
      const r = await api.teacher.patchAttendance(lessonId, records);
      setChanged({});
      setToast({ title: "Посещаемость сохранена", subtitle: `Сохранено записей: ${r.saved_count}`, tone: "success" });
    } catch (err) {
      setToast({ title: "Ошибка", subtitle: err instanceof ApiError ? err.message : "Не удалось сохранить", tone: "error" });
    } finally {
      lock.current=false;
      setSaving(false);
    }
  }

  function mark(id:number,status:AttendanceValue) {
    setChanged(previous=>({...previous,[id]:status}));
    setStudents(previous=>previous.map(s=>s.student_id===id?{...s,status}:s));
  }

  const selectedLesson=lessons.find(l=>l.id===lessonId);
  if(window.matchMedia("(min-width: 901px)").matches&&selectedLesson?.discipline_id)return <Navigate replace to={`/teacher/disciplines/${selectedLesson.discipline_id}?tab=attendance&group_id=${selectedLesson.group_id??""}${params.has("lesson_id")?`&lesson_id=${selectedLesson.id}`:""}`}/>;
  return (
    <>
      <div className="back-link-row"><Link to="/teacher/schedule"><ArrowLeft size={18}/> К расписанию</Link></div>
      <div className="page-heading">
        <div>
          <h1>Журнал посещаемости</h1>
          <p className="muted">{lessons.find(l=>l.id===lessonId)?.discipline_name}</p>
        </div>
        
      </div>

      {optRes.loading && <div className="state-box">Загружаем занятия…</div>}
      {optRes.error && <div className="state-box state-error">{optRes.error}</div>}
      {!optRes.loading && !optRes.error && (
        <>
          <div className="attendance-toolbar inline-actions mobile-journal-select">
            <select
              className="text-input"
              aria-label="Группа и занятие"
              value={lessonId ?? ""}
              disabled={saving}
              onChange={(e) => setLessonId(Number(e.target.value))}
            >
              {lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.group_name} · {formatDate(l.starts_at)}{l.pair_number?`, ${l.pair_number} пара`:""}
                </option>
              ))}
            </select>
          </div>
          <section className="card mobile-teacher-journal"><div className="card-header"><div className="card-heading"><span className="card-icon"><CalendarDays size={20}/></span><h2>Журнал</h2></div><span className="status-badge status-neutral">{students.filter(s=>s.status).length} из {students.length}</span></div><SearchField value={query} onChange={setQuery} placeholder="Поиск студента"/><p className="mobile-journal-legend">+ Был　 Н Пропуск　 У По уваж. причине</p>

          {loading ? (
            <div className="state-box">Загружаем список студентов…</div>
          ) : lessonError ? <div className="state-box state-error">{lessonError}</div> : (
            <div className="attendance-editor-list">
              {!students.some(st=>matchesSearch(st.full_name,query))&&<p className="kit-search-state">Студенты не найдены</p>}
              {students.filter(st=>matchesSearch(st.full_name,query)).map((st) => (
                <div key={st.student_id} className="attendance-editor-row">
                  <AvatarSquare name={st.full_name} size="md" tone="blue" />
                  <div className="attendance-student-name">
                    <strong>{formatShortFio(st.full_name)}</strong>
                    <small>{lessons.find(l=>l.id===lessonId)?.group_name}</small>
                  </div>
                  <div className="attendance-actions">
                    <button
                      type="button"
                      className={`attendance-button${st.status === "present" ? " selected present" : ""}`}
                      aria-label={`Присутствовал: ${st.full_name}`} aria-pressed={st.status === "present"}
                      disabled={saving}
                      onClick={() => mark(st.student_id, "present")}
                    >
                      +
                    </button>
                    <button
                      type="button"
                      className={`attendance-button${st.status === "absent" ? " selected absent" : ""}`}
                      aria-label={`Отсутствовал: ${st.full_name}`} aria-pressed={st.status === "absent"}
                      disabled={saving}
                      onClick={() => mark(st.student_id, "absent")}
                    >
                      Н
                    </button>
                    <button
                      type="button"
                      className={`attendance-button${st.status === "excused" ? " selected excused" : ""}`}
                      aria-label={`Уважительная причина: ${st.full_name}`} aria-pressed={st.status === "excused"}
                      disabled={saving}
                      onClick={() => mark(st.student_id, "excused")}
                    >
                      У
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section><div className="mobile-action-bar"><button type="button" className="button button-primary button-wide" disabled={saving||loading||Boolean(lessonError)||!students.length} onClick={save}>{saving?"Сохраняем…":"Сохранить отметки"}</button></div></>
      )}

      
      <ToastBanner toast={toast} onClose={() => setToast(null)} />
    </>
  );
}
