import { SearchField } from "../../components/ui/SearchField";
import { matchesSearch } from "../../lib/format";
import { useMemo, useState, useEffect } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, FileText, X, ClipboardList, ChevronRight, CalendarCheck, ChevronUp, ChevronDown } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { useResource } from "../../lib/hooks";
import { formatDateTime, formatNumericDayMonth, quantity, lessonTone } from "../../lib/format";
import type { AttendanceValue, TeacherMatrixStudentRow } from "../../lib/types";
import { AcademicTags, AttachmentRow, MaterialCategories, AttendanceChip, AvatarSquare, BrsBar, DonutRing, ToastBanner } from "../../components/ui/FigmaUI";


function StudentDrawerCard({
  student,
  onClose,
}: {
  student: TeacherMatrixStudentRow;
  onClose: () => void;
}) {
  const tkPct = student.tasks_total ? Math.round((student.reviewed_count / student.tasks_total) * 100) : 0;

  return (
    <aside className="card student-drawer-card">
      <div className="card-header">
        <div className="card-heading">
          <h2>Карточка студента</h2>
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Закрыть карточку">
          <X size={16} />
        </button>
      </div>

      <div className="submission-student">
        <AvatarSquare name={student.full_name} size="md" tone="blue" />
        <div>
          <strong>{student.full_name}</strong>
          <small>{student.group_name} · @{student.username}</small>
        </div>
      </div>

      <div style={{ marginBottom: 14 }}>
        <div className="inline-actions" style={{ justifyContent: "space-between", marginBottom: 6, fontSize: 12 }}>
          <span className="muted">Итоговый БРС</span>
          <strong>{student.total_score} / 100</strong>
        </div>
        <BrsBar score={student.tk_score} maxScore={student.tk_max} attendancePercent={student.attendance_percent} height={8} />
      </div>

      <div className="drawer-donuts">
        <DonutRing percent={tkPct} sublabel="ТК" tone="blue" size={96} strokeWidth={9} />
        <DonutRing
          percent={student.attendance_percent}
          sublabel="Посещ."
          tone={student.attendance_percent >= 75 ? "green" : "warning"}
          size={96}
          strokeWidth={9}
        />
      </div>

      <div className="stats-list">
        <div><span>Проверено работ</span><strong>{student.reviewed_count} из {student.tasks_total}</strong></div>
        <div><span>Ожидают проверки</span><strong>{student.pending_count}</strong></div>
        <div><span>Не сдано</span><strong>{student.not_submitted_count}</strong></div>
        <div><span>Посещено занятий</span><strong>{student.attendance_present} из {student.attendance_marked || student.attendance_total}</strong></div>
      </div>
    </aside>
  );
}

export function TeacherDisciplinePage() {
  const { disciplineId } = useParams();
  const id = Number(disciplineId);
  const [params,setParams]=useSearchParams();
  const initialGroup=Number(params.get("group_id"))||undefined;
  const detailRes = useResource(() => api.teacher.discipline(id), [id]);
  const [selectedGroupId, setSelectedGroupId] = useState<number | undefined>(initialGroup);
  const matrixRes = useResource(() => api.teacher.disciplineMatrix(id, selectedGroupId), [id, selectedGroupId]);
  const subsRes = useResource(() => api.teacher.submissions({ discipline_id: id }), [id]);

  const tabParam=params.get("tab");const tab=tabParam==="tasks"||tabParam==="grades"||tabParam==="attendance"?tabParam:"overview";
  const setTab=(next:typeof tab)=>{const copy=new URLSearchParams(params);copy.set("tab",next);copy.delete("task_id");setParams(copy);};
  const [taskFilter, setTaskFilter] = useState<string>(params.get("task_id")??"all");
  const [statusFilter, setStatusFilter] = useState<string>("pending");
  const [lessonFilter,setLessonFilter]=useState("");
  const [columnOpen,setColumnOpen]=useState(false);const [hiddenColumns,setHiddenColumns]=useState<string[]>([]);
  const [sortDesc,setSortDesc]=useState(false);
  const [studentSearch, setStudentSearch] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);

  // Inline attendance matrix editing
  const [editingMatrix, setEditingMatrix] = useState(false);
  const [pendingCells, setPendingCells] = useState<Record<string, AttendanceValue>>({});
  const [savingMatrix, setSavingMatrix] = useState(false);

  // Study material upload form
  const [toast, setToast] = useState<{ title: string; subtitle?: string; tone?: "success" | "error" } | null>(null);



  useEffect(()=>{setTaskFilter(params.get("task_id")??"all");},[params]);
  useEffect(()=>{setEditingMatrix(false);setPendingCells({});setStudentSearch("");setSelectedStudentId(null);},[tab,selectedGroupId]);
  useEffect(()=>{setLessonFilter(params.get("lesson_id")??"");},[params]);
  const selectedStudent = useMemo(
    () => (matrixRes.data?.students ?? []).find((s) => s.student_id === selectedStudentId) ?? null,
    [matrixRes.data?.students, selectedStudentId],
  );

  const filteredSubs = useMemo(() => {
    const q = studentSearch;
    return (subsRes.data ?? []).filter((s) => {
      if (selectedGroupId && s.group_id !== selectedGroupId) return false;
      if (taskFilter !== "all" && String(s.task_id) !== taskFilter) return false;
      if(statusFilter==="pending"&&!["submitted","in_review"].includes(s.review_status))return false;
      if (statusFilter !== "all" && statusFilter!=="pending" && s.review_status !== statusFilter) return false;
      if (q && !matchesSearch(s.student_name, q)) return false;
      return true;
    });
  }, [subsRes.data, selectedGroupId, taskFilter, statusFilter, studentSearch]);

  function cycleCell(studentId: number, lessonId: number, current: AttendanceValue | null) {
    const order: AttendanceValue[] = ["present", "absent", "excused"];
    const next = current ? order[(order.indexOf(current) + 1) % order.length] : "present";
    setPendingCells((prev) => ({ ...prev, [`${studentId}:${lessonId}`]: next }));
  }

  async function saveMatrixAttendance() {
    const entries = Object.entries(pendingCells);
    if (entries.length === 0) {
      setEditingMatrix(false);
      return;
    }
    const byLesson = new Map<number, Array<{ student_id: number; status: AttendanceValue }>>();
    for (const [key, status] of entries) {
      const [sIdStr, lIdStr] = key.split(":");
      const lId = Number(lIdStr);
      const list = byLesson.get(lId) ?? [];
      list.push({ student_id: Number(sIdStr), status });
      byLesson.set(lId, list);
    }
    setSavingMatrix(true);
    try {
      await Promise.all(
        Array.from(byLesson.entries()).map(([lId, records]) => api.teacher.patchAttendance(lId, records)),
      );
      setPendingCells({});
      setEditingMatrix(false);
      await Promise.all([matrixRes.reload(), detailRes.reload()]);
      setToast({ title: "Журнал посещаемости обновлён", subtitle: `Сохранено изменений: ${entries.length}`, tone: "success" });
    } catch (err) {
      setToast({ title: "Ошибка сохранения", subtitle: err instanceof ApiError ? err.message : "Попробуйте снова", tone: "error" });
    } finally {
      setSavingMatrix(false);
    }
  }

  if (detailRes.loading) return <div className="state-box">Загружаем дисциплину…</div>;
  if (detailRes.error || !detailRes.data) return <div className="state-box state-error">{detailRes.error || "Дисциплина не найдена"}</div>;

  const detail = detailRes.data;
  const matrix = matrixRes.data;
  const groupSelect=(all=false)=><select className="text-input" aria-label="Группа" value={selectedGroupId??(all?"":matrix?.selected_group_id??"")} onChange={e=>{setSelectedGroupId(e.target.value?Number(e.target.value):undefined);setPendingCells({});setLessonFilter("");const next=new URLSearchParams(params);next.delete("lesson_id");if(e.target.value)next.set("group_id",e.target.value);else next.delete("group_id");setParams(next);}}>{all&&<option value="">Все группы</option>}{detail.groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select>;
  const sortHeader=<button className="plain-link matrix-sort" onClick={()=>setSortDesc(v=>!v)}>ФИО студента {sortDesc?<ChevronDown size={16}/>:<ChevronUp size={16}/>}</button>;
  const searchInput=<div className={`matrix-search-slot${tab==="tasks"?" matrix-search-narrow":""}`}><SearchField value={studentSearch} onChange={setStudentSearch} placeholder="Поиск студента"/></div>;
  const rows=(matrix?.students??[]).filter(st=>matchesSearch(st.full_name, studentSearch)).sort((a,b)=>a.full_name.localeCompare(b.full_name,"ru")*(sortDesc?-1:1));
  const gradeTasks=matrix?.tasks??[];
  const visibleTasks=gradeTasks.filter(t=>!hiddenColumns.includes(String(t.id)));
  const lessonColumns=(matrix?.lessons??[]).filter(l=>!lessonFilter||String(l.id)===lessonFilter);
  const segments=matrix?.students[0]?.brs?.segments??[];
  const seg=(key:string)=>segments.find(s=>s.key===key)?.max_score;
  const extraKeys=["employment","achievements","extra"];
  const extraNames=["Труд.","Дост.","Доп."];
  const taskName=(t:typeof gradeTasks[number])=>{const n=t.title.match(/\d+/)?.[0]??"";return `${t.category==="semester"?"СК":/самостоятель/i.test(t.title)?"СР":/лаборатор/i.test(t.title)?"ЛР":/контроль/i.test(t.title)?"КР":"ПЗ"}${n}`;};
  const pickTask=(taskId:number)=>{const next=new URLSearchParams(params);next.set("tab","tasks");next.set("task_id",String(taskId));setParams(next);setStatusFilter("pending");};

  const activeTaskIndex = tab==="tasks" ? detail.tasks.findIndex(t=>String(t.id)===taskFilter) : -1;
  const activeTask = detail.tasks[activeTaskIndex];
  return (
    <>
      {!activeTask && <><div className="back-link-row mobile-only">
        <Link to="/teacher/disciplines"><ArrowLeft size={14} /> К списку дисциплин</Link>
      </div>

      <div className="page-heading">
        <div>
          <AcademicTags data={detail.discipline}/><h1>{detail.discipline.name}</h1>
          {detail.discipline.department&&<p className="muted">{detail.discipline.department}</p>}
        </div>

      </div>

      <div className="tabs-row" role="tablist">
        {[
          { key: "overview", label: "Обзор" },
          { key: "tasks", label: "Учебные работы" },
          { key: "grades", label: "Оценки" },
          { key: "attendance", label: "Посещаемость" },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            className={`tab-button${tab === item.key ? " active" : ""}`}
            onClick={() => setTab(item.key as typeof tab)}
          >
            {item.label}
          </button>
        ))}
      </div></>}

      {tab === "overview" && (
        <div className="teacher-overview-grid">
          <div className="form-stack">
            <section className="card">
              <div className="card-header">
                <div className="card-heading"><span className="card-icon"><ClipboardList size={20}/></span><h2>Работы</h2></div>
                <span className="status-badge status-warning">{detail.submission_counts.submitted+detail.submission_counts.in_review} ответов на проверке</span>
              </div>
              {detail.tasks.length === 0 ? (
                <div className="empty-state"><strong>Заданий пока нет</strong></div>
              ) : (
                <div className="stack-list">
                  {detail.tasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="list-row"
                      style={{ textAlign: "left", cursor: "pointer" }}
                      onClick={() => {
                        pickTask(t.id);
                      }}
                    >
                      <div className="list-row-main">
                        <strong>{t.title}</strong>
                        <small>Дедлайн: {formatDateTime(t.deadline)} · до {t.max_score} б.</small>
                      </div>
                      <div className="inline-actions">
                        {(t.pending_count ?? 0) > 0 && (
                          <span className="status-badge status-warning">{t.pending_count} на проверке</span>
                        )}
                        
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>


          </div>

          <section className="card">
            <div className="card-header">
              <div className="card-heading"><h2>Сводка по группам</h2></div>{groupSelect(true)}
            </div>
            <div className="queue-summary">
              <div>
                <strong>{detail.avg_score ?? 0}</strong>
                <span>Средний БРС</span>
              </div>
              <div>
                <strong>{detail.attendance_percent}%</strong>
                <span>Посещаемость</span>
              </div>
              <div>
                <strong>{detail.student_count ?? 0}</strong>
                <span>Студентов</span>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Группа</th>
                    <th>БРС</th>
                    <th>Посещ.</th>
                    <th>&lt; 40</th>
                    <th>Журналы</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.groups.filter(g=>!selectedGroupId||g.id===selectedGroupId).map((g) => (
                    <tr key={g.id}>
                      <td><strong>{g.name}</strong></td>
                      <td>{g.avg_score ?? 0}</td>
                      <td>{g.attendance_percent ?? 0}%</td>
                      <td>
                        {(g.below_threshold_count ?? 0) > 0 ? (
                          <span className="status-badge status-danger">{g.below_threshold_count}</span>
                        ) : (
                          <span className="status-badge status-success">0</span>
                        )}
                      </td>
                      <td>
                        <div className="inline-actions" style={{ gap: 4 }}>
                          <button
                            type="button"
                            className="button button-quiet button-small"
                            onClick={() => {
                              setSelectedGroupId(g.id);
                              setTab("grades");
                            }}
                          >
                            Оценки <ArrowUpRight size={12} />
                          </button>
                          <button
                            type="button"
                            className="button button-quiet button-small"
                            onClick={() => {
                              setSelectedGroupId(g.id);
                              setTab("attendance");
                            }}
                          >
                            Посещ. <ArrowUpRight size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="card overview-materials"><div className="card-header"><div className="card-heading"><span className="card-icon"><FileText size={16}/></span><h2>Материалы</h2></div></div><MaterialCategories materials={detail.materials}/></section>
        </div>
      )}

      {tab==="tasks" && (!activeTask ? <section className="card">
        <div className="card-header"><div className="card-heading"><span className="card-icon"><ClipboardList size={20}/></span><h2>Учебные работы</h2></div></div>
        <div className="stack-list">{detail.tasks.map(t=><button type="button" className="list-row" key={t.id} onClick={()=>pickTask(t.id)}><div className="list-row-main"><strong>{t.title}</strong><small>{t.description}</small></div>{!!t.pending_count&&<span className="status-badge status-warning">{quantity(t.pending_count,"ответ","ответа","ответов")}</span>}<ChevronRight size={16}/></button>)}</div>
      </section> : <>
        <div className="task-nav-bar">
          <button type="button" className="button button-quiet" onClick={()=>setTab("tasks")}><ArrowLeft size={16}/>К учебным работам</button>
          <div className="inline-actions desktop-only">
            {detail.tasks[activeTaskIndex-1]&&<button type="button" className="button button-quiet" onClick={()=>pickTask(detail.tasks[activeTaskIndex-1].id)}>Предыдущая работа</button>}
            {detail.tasks[activeTaskIndex+1]&&<button type="button" className="button button-quiet" onClick={()=>pickTask(detail.tasks[activeTaskIndex+1].id)}>Следующая работа</button>}
          </div>
        </div>
        <div className="page-heading teacher-task-heading"><div><h1>{activeTask.title}</h1><div className="task-title-meta">
          <Link className="kit-link" to={`/teacher/disciplines/${id}`}>{detail.discipline.name}</Link>
          <AcademicTags data={detail.discipline}/>
        </div></div></div>
        <section className="card teacher-answer-list">
          <div className="card-header"><div className="card-heading"><span className="card-icon"><ClipboardList size={20} strokeWidth={1.5}/></span><h2>Ответы студентов</h2></div></div>
          <div className="figma-matrix-toolbar">{groupSelect(true)}
            <select className="text-input" aria-label="Статус проверки" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}>
              <option value="pending">На проверке</option><option value="all">Все статусы</option><option value="reviewed">Оценено</option><option value="revision_requested">На доработку</option>
            </select>
            {searchInput}<small className="matrix-count">{quantity(filteredSubs.length,"ответ","ответа","ответов")}</small>
          </div>
          {subsRes.loading ? <div className="state-box">Загрузка…</div> : subsRes.error ? <div className="state-box state-error">{subsRes.error}</div> :
          <div className="table-wrap figma-matrix"><table><thead><tr><th scope="col">{sortHeader}</th><th scope="col">Вложения студента</th><th scope="col">Балл за работу /{activeTask.max_score}</th></tr></thead>
          <tbody>{[...filteredSubs].sort((a,b)=>a.student_name.localeCompare(b.student_name,"ru")*(sortDesc?-1:1)).map(s=><tr key={s.id}>
            <td><Link className="kit-link" to={`/teacher/submissions/${s.id}`}>{s.student_name}</Link></td>
            <td><div className="submission-attachments">{(s.attachments??[]).map(file=><AttachmentRow key={file.id} file={file}/>)}</div></td>
            <td>{s.score??"—"} / {s.max_score??"—"}</td>
          </tr>)}</tbody></table>
          {!filteredSubs.length&&<div className="empty-state" role="status">Нет ответов по выбранным фильтрам</div>}</div>}
        </section>
      </>)}

      {tab==="grades"&&<div className={`matrix-layout${selectedStudent?" with-drawer":""}`}><section className="card"><div className="card-header"><div className="card-heading"><span className="card-icon"><ClipboardList size={20}/></span><h2>Журнал оценок</h2></div></div><div className="figma-matrix-toolbar">{groupSelect()}{searchInput}<span className="matrix-count"/><div className="kit-menu-anchor"><button className="button button-secondary" onClick={()=>setColumnOpen(v=>!v)}>Столбцы</button>{columnOpen&&<div className="kit-popover">{gradeTasks.map(t=><label key={t.id}><input type="checkbox" checked={!hiddenColumns.includes(String(t.id))} onChange={e=>setHiddenColumns(old=>e.target.checked?old.filter(x=>x!==String(t.id)):[...old,String(t.id)])}/>{t.title}</label>)}</div>}</div><small>{quantity(matrix?.students.length??0,"студент","студента","студентов")}</small></div>{matrixRes.error?<div className="state-box state-error">{matrixRes.error}</div>:matrixRes.loading?<div className="state-box">Загрузка…</div>:<div className="table-wrap figma-matrix grade-matrix"><table><thead><tr><th rowSpan={2}>{sortHeader}</th><th colSpan={2}>Сводные баллы</th>{visibleTasks.some(t=>t.category!=="semester")&&<th className="matrix-tk" colSpan={visibleTasks.filter(t=>t.category!=="semester").length}>Текущий контроль</th>}{visibleTasks.some(t=>t.category==="semester")&&<th className="matrix-semester" colSpan={visibleTasks.filter(t=>t.category==="semester").length}>Семестр</th>}<th colSpan={3}>Дополнительные баллы</th><th>Итого</th></tr><tr><th>ТК /{seg("current")??gradeTasks.filter(t=>t.category==="current").reduce((n,t)=>n+t.max_score,0)}</th><th>Посещ. /{seg("attendance")??0}</th>{[...visibleTasks.filter(t=>t.category!=="semester"),...visibleTasks.filter(t=>t.category==="semester")].map(t=><th key={t.id} title={t.title}>{taskName(t)} /{t.max_score}</th>)}{extraKeys.map((key,i)=><th key={key}>{extraNames[i]} /{seg(key)??0}</th>)}<th>БРС /{matrix?.students[0]?.brs?.max_score??0}</th></tr></thead><tbody>{rows.map(st=><tr key={st.student_id}><td><button className="kit-link plain-link" onClick={()=>setSelectedStudentId(st.student_id)}>{st.full_name}</button></td><td>{st.tk_score}</td><td>{st.attendance_score}</td>{[...visibleTasks.filter(t=>t.category!=="semester"),...visibleTasks.filter(t=>t.category==="semester")].map(t=><td key={t.id}>{st.grades_by_task[String(t.id)]?.score??"—"}</td>)}{extraKeys.map(key=><td key={key}>{st.brs?.segments.find(s=>s.key===key)?.score||"—"}</td>)}<td>{st.total_score}</td></tr>)}</tbody></table></div>}<small className="muted">{quantity(matrix?.students.length??0,"студент","студента","студентов")} · максимальные баллы указаны в заголовках столбцов</small></section>{selectedStudent&&<StudentDrawerCard student={selectedStudent} onClose={()=>setSelectedStudentId(null)}/>}</div>}
      {tab==="attendance"&&<section className="card"><div className="card-header"><div className="card-heading"><span className="card-icon"><CalendarCheck size={20}/></span><h2>Журнал посещаемости</h2></div></div><div className="figma-matrix-toolbar">{groupSelect()}<select className="text-input" aria-label="Занятие" value={lessonFilter} onChange={e=>setLessonFilter(e.target.value)}><option value="">Все занятия</option>{matrix?.lessons.map(l=><option key={l.id} value={l.id}>{formatNumericDayMonth(l.starts_at)} · {l.pair_number??""} пара</option>)}</select>{searchInput}<span className="matrix-count"/><Link className="button button-secondary" to="/support/qr">Открыть QR</Link>{editingMatrix?<button className="button button-primary" disabled={savingMatrix} onClick={saveMatrixAttendance}>{savingMatrix?"Сохраняем…":"Сохранить"}</button>:<button className="button button-primary" onClick={()=>setEditingMatrix(true)}>Редактировать</button>}</div>{matrixRes.error?<div className="state-box state-error">{matrixRes.error}</div>:matrixRes.loading?<div className="state-box">Загрузка…</div>:<div className="table-wrap figma-matrix attendance-matrix"><table><thead><tr><th>{sortHeader}</th>{lessonColumns.map(l=><th key={l.id}><span className={`status-badge status-${lessonTone(l.lesson_type)}`}>{l.lesson_type??(l.pair_number?`${l.pair_number} пара`:"—")}</span><small>{formatNumericDayMonth(l.starts_at)}</small></th>)}<th>Всего</th><th>Пос., %</th></tr></thead><tbody>{rows.map(st=><tr key={st.student_id}><td>{st.full_name}</td>{lessonColumns.map(l=>{const effective=pendingCells[`${st.student_id}:${l.id}`]??st.attendance_by_lesson[String(l.id)]??null;return <td key={l.id}>{editingMatrix?<button type="button" className="plain-link" disabled={savingMatrix} onClick={()=>cycleCell(st.student_id,l.id,effective)} aria-label={`${st.full_name}, ${formatNumericDayMonth(l.starts_at)}: изменить отметку`}><AttendanceChip size="sm" status={effective}/></button>:<AttendanceChip size="sm" status={effective}/>}</td>})}<td>{st.attendance_present}/{st.attendance_marked}</td><td className={st.attendance_marked>0&&st.attendance_percent<50?"attendance-low":""}>{st.attendance_marked?`${st.attendance_percent}%`:"—"}</td></tr>)}</tbody></table></div>}<div className="figma-matrix-legend"><AttendanceChip size="sm" status="present"/>Присутствовал <AttendanceChip size="sm" status="absent"/>Отсутствовал <AttendanceChip size="sm" status="excused"/>Уважительная причина <AttendanceChip size="sm" status={null}/>Не отмечено <span className="matrix-count"/><small>{quantity(matrix?.students.length??0,"студент","студента","студентов")} · {quantity(matrix?.lessons.length??0,"занятие","занятия","занятий")} · % по отмеченным занятиям</small></div></section>}

      <ToastBanner toast={toast} onClose={() => setToast(null)} />
    </>
  );
}
