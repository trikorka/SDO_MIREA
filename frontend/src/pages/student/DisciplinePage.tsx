import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, BookOpen, CheckSquare, ClipboardCheck, FileText, Users } from "lucide-react";
import { api } from "../../lib/api";
import { useResource } from "../../lib/hooks";

import { formatDateTime, formatShortDate, getAttendanceLabel, getReviewLabel } from "../../lib/format";

import { AcademicTags, MaterialCategories, AttendanceChip, AvatarSquare, BrsBar, BrsBreakdown, DonutRing } from "../../components/ui/FigmaUI";
import { GroupAttendance } from "../../components/ui/GroupAttendance";
import { reviewBadgeClass } from "./pageHelpers";



export function StudentDisciplinePage() {
  const { disciplineId } = useParams();
  const id = Number(disciplineId);
  const res = useResource(() => api.student.discipline(id), [id]);
  const [params, setParams] = useSearchParams();
  const requestedTab = params.get("tab");
  const tab = requestedTab === "tasks" || requestedTab === "participants" || requestedTab === "attendance" ? requestedTab : "overview";
  const setTab = (next: typeof tab) => setParams(next === "overview" ? {} : { tab: next });

  if (res.loading) return <div className="state-box">Загружаем дисциплину…</div>;
  if (res.error || !res.data) return <div className="state-box state-error">{res.error || "Дисциплина не найдена"}</div>;

  const data = res.data;
  const maxScore = data.score_max;
  const threshold=data.brs?.threshold;
  const forecastTone=threshold!=null&&data.score_total>=threshold?"success":"neutral";
  const forecastText=threshold!=null&&data.score_total>=threshold?"Прогноз: зачтено":"";

  const currentTasks=data.tasks.filter(t=>!t.category||t.category==="current");
  const completedTasks=currentTasks.filter(t=>t.submission_status==="reviewed").length;
  const tkPercent=currentTasks.length?Math.round(completedTasks/currentTasks.length*100):0;
  const tk=data.brs?.segments.find(s=>s.key==="current");
  const tasksFor=(category:string)=>data.tasks.filter(t=>t.category===category);

  return (
    <>
      <div className={`back-link-row mobile-only${tab === "attendance" ? " journal-hide-mobile" : ""}`}>
        <Link to="/student/disciplines"><ArrowLeft size={14} /> К списку курсов</Link>
      </div>

      <div className={`page-heading${tab === "attendance" ? " journal-hide-mobile" : ""}`}>
        <div>
          <div className="inline-actions" style={{ marginBottom: 8 }}>
            <AcademicTags data={data.discipline}/>
          </div>
          <h1>{data.discipline.name}</h1>
          {data.discipline.department&&<p className="muted">{data.discipline.department}</p>}
        </div>
      </div>

      <div className={`tabs-row${tab === "attendance" ? " journal-hide-mobile" : ""}`} role="tablist">
        {[
          { key: "overview", label: "Обзор" },
          { key: "tasks", label: "Учебные работы" },
          { key: "participants", label: "Участники" },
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
      </div>

      {tab === "overview" && <div className="student-overview-grid">
            <section className="card overview-brs">
              <div className="card-header">
                <div className="card-heading">
                  <span className="card-icon"><BookOpen size={16} /></span>
                  <h2>БРС</h2>
                </div>
                {forecastText&&<span className={`status-badge status-${forecastTone}`}>{forecastText}</span>}
              </div>
              <div className="score-overview">
                <strong>
                  {data.score_total} <span>/ {maxScore} баллов</span>
                </strong>
                <BrsBar
                  score={data.score_total}
                  maxScore={maxScore}
                  segments={data.brs?.segments} showThreshold={threshold!=null} threshold={threshold??undefined} height={10}
                />
              </div>
              <BrsBreakdown score={data.score_total} maxScore={maxScore} segments={data.brs?.segments}/>
            </section>            <section className="card overview-works">
              <div className="card-header">
                <div className="card-heading">
                  <span className="card-icon"><CheckSquare size={16} /></span>
                  <h2>Ближайшие работы</h2>
                </div>
                <button type="button" className="button button-quiet button-small" onClick={() => setTab("tasks")}>
                  Все работы <ArrowUpRight size={13} />
                </button>
              </div>
              {data.tasks.length === 0 ? (
                <div className="empty-state"><strong>Заданий пока нет</strong></div>
              ) : (
                <div className="stack-list">
                  {data.tasks.slice(0, 4).map((t) => (
                    <Link key={t.id} to={`/student/work/${t.id}`} className="list-row">
                      <div className="list-row-main">
                        <strong>{t.title}</strong>
                        <small>Срок: {formatDateTime(t.deadline)}</small>
                      </div>
                      <div className="list-row-meta">
                        <strong>{t.score != null ? `${t.score} / ${t.max_score}` : `до ${t.max_score} б.`}</strong>
                        <span className={reviewBadgeClass(t.submission_status)}>{getReviewLabel(t.submission_status)}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>            <section className="card overview-attendance">
              <div className="card-header">
                <div className="card-heading">
                  <span className="card-icon icon-green"><ClipboardCheck size={16} /></span>
                  <h2>Посещения</h2>
                </div>
                <button type="button" className="button button-quiet button-small" onClick={() => setTab("attendance")}>
                  Журнал <ArrowUpRight size={13} />
                </button>
              </div>
              <div className="attendance-summary">
                <strong>
                  {data.attendance.present + (data.attendance.excused ?? 0)} <span>из {data.attendance.total_lessons} ({data.attendance.percent}%)</span>
                </strong>
                <div className="att-chip-grid">
                  {data.attendance_history.map((item, idx) => (
                    <AttendanceChip
                      key={idx}
                      status={item.status}
                      title={`${formatShortDate(item.starts_at)} — ${item.lesson_topic} (${getAttendanceLabel(item.status)})`}
                    />
                  ))}
                </div>
              </div>
            </section>            <section className="card overview-teachers">
              <div className="card-header">
                <div className="card-heading">
                  <span className="card-icon"><Users size={16} /></span>
                  <h2>Преподаватели</h2>
                </div>
              </div>
              {(data.teachers ?? []).length === 0 ? (
                <p className="muted">Преподаватель не назначен</p>
              ) : (
                <div className="stack-list">
                  {(data.teachers ?? []).map((t) => (
                    <div key={t.id} className="list-row">
                      <AvatarSquare name={t.full_name} size="sm" tone="blue" />
                      <div className="list-row-main">
                        <strong>{t.full_name}</strong>
                        <small>Преподаватель дисциплины</small>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>            <section className="card overview-materials"><div className="card-header"><div className="card-heading"><span className="card-icon"><FileText size={16}/></span><h2>Материалы</h2></div></div><MaterialCategories materials={data.materials}/></section>
      </div>}

      {tab === "tasks" && (
        <div className="figma-task-category-grid">
          <section className="card category-current">
            <div className="card-header">
              <div className="card-heading">
                <span className="card-icon"><CheckSquare size={16} /></span>
                <h2>Текущий контроль</h2>
              </div>
            </div>
            {currentTasks.length === 0 ? (
              <div className="empty-state"><strong>Заданий по дисциплине нет</strong></div>
            ) : (
              <div className="stack-list">
                {currentTasks.map((t) => (
                  <Link key={t.id} to={`/student/work/${t.id}`} className="list-row">
                    <div className="list-row-main">
                      <strong>{t.title}</strong>
                      <small>{t.description}</small>
                    </div>
                    <div className="list-row-meta">
                      <strong>{t.score != null ? `${t.score} / ${t.max_score}` : `— / ${t.max_score}`}</strong>
                      <span className={reviewBadgeClass(t.submission_status)}>{getReviewLabel(t.submission_status)}</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="card" style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 12 }}>
            <div className="card-header" style={{ width: "100%" }}>
              <div className="card-heading">
                <h2>Выполнение ТК</h2>
              </div>
            </div>
            <DonutRing percent={tkPercent} sublabel="выполнено" tone="blue" size={132} strokeWidth={12} />
            <p className="muted" style={{ margin: 0 }}>
              Оценено работ: <strong>{completedTasks}</strong> из <strong>{currentTasks.length}</strong>
            </p><div className="stats-list"><div><span>Баллы ТК</span><strong>{tk?.score??0} из {tk?.max_score??0}</strong></div></div>
          </section>{[{key:"independent",title:"Самостоятельные работы"},{key:"semester",title:"Семестровый контроль"}].map(c=><section className="card category-secondary" key={c.key}><div className="card-header"><div className="card-heading"><span className="card-icon"><BookOpen size={20}/></span><h2>{c.title}</h2></div></div>{tasksFor(c.key).map(t=><Link className="list-row" key={t.id} to={`/student/work/${t.id}`}><strong>{t.title}</strong><ArrowUpRight size={16}/></Link>)}{!tasksFor(c.key).length&&<p className="muted">Работ пока нет</p>}</section>)}
        </div>
      )}

      {tab === "participants" && <div className="state-box">Раздел недоступен в демонстрационной версии.</div>}

      {tab === "attendance" && <GroupAttendance key={id} data={data}/>}
    </>
  );
}
