import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft, ArrowUpRight, Bell, BookOpen, CalendarDays, Check, CheckCircle2,
  ClipboardCheck, Clock, Download, Edit3, ExternalLink, FileText, Plus, QrCode,
  RotateCcw, Save, Send, Trash2, Upload, Users, X,
} from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import { api, ApiError, downloadProtectedFile } from "../../lib/api";
import { useResource } from "../../lib/hooks";
import {
  formatDate, formatDateTime, formatFullRussianDate, formatGreetingName,
  formatNumericDayMonth, formatShortDate, formatShortFio, formatTime,
  formatTimeRange, getAttendanceLabel, getLessonTypeTag, getReviewLabel,
} from "../../lib/format";
import type {
  AttendanceValue, ScheduleItem, TeacherMatrixStudentRow,
} from "../../lib/types";
import {
  AttendanceChip, AvatarSquare, BrsBar, DonutRing, MarkdownPreview,
  ModalDialog, QrCodeCard, ToastBanner,
} from "../../components/ui/FigmaUI";

function reviewBadgeClass(status: string | null | undefined) {
  if (status === "reviewed") return "status-badge status-success";
  if (status === "revision_requested") return "status-badge status-danger";
  if (status === "in_review") return "status-badge status-info";
  if (status === "submitted") return "status-badge status-warning";
  return "status-badge status-neutral";
}

function groupScheduleByDay(items: ScheduleItem[]) {
  const map = new Map<string, ScheduleItem[]>();
  for (const item of items) {
    const key = formatDate(item.starts_at, { weekday: "long", day: "numeric", month: "long" });
    const list = map.get(key) ?? [];
    list.push(item);
    map.set(key, list);
  }
  return Array.from(map.entries());
}

export function TeacherDashboardPage() {
  const { user } = useAuth();
  const dashRes = useResource(() => api.teacher.dashboard(), []);
  const attOptRes = useResource(() => api.teacher.attendanceOptions(), []);
  const notifRes = useResource(() => api.notifications.list(), []);

  const [queueDiscFilter, setQueueDiscFilter] = useState<string>("all");
  const [selectedLessonId, setSelectedLessonId] = useState<number | null>(null);
  const [lessonStudents, setLessonStudents] = useState<Array<{ student_id: number; full_name: string; status: AttendanceValue | null }>>([]);
  const [loadingLesson, setLoadingLesson] = useState(false);
  const [savingAtt, setSavingAtt] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [toast, setToast] = useState<{ title: string; subtitle?: string; tone?: "success" | "error" } | null>(null);

  const lessons = attOptRes.data?.lessons ?? [];

  useEffect(() => {
    if (!selectedLessonId && lessons.length > 0) {
      setSelectedLessonId(lessons[0].id);
    }
  }, [lessons, selectedLessonId]);

  const loadLessonAttendance = useCallback(async (lessonId: number) => {
    setLoadingLesson(true);
    try {
      const data = await api.teacher.lessonAttendance(lessonId);
      setLessonStudents(data.students);
    } catch {
      setLessonStudents([]);
    } finally {
      setLoadingLesson(false);
    }
  }, []);

  useEffect(() => {
    if (selectedLessonId) void loadLessonAttendance(selectedLessonId);
  }, [selectedLessonId, loadLessonAttendance]);

  const currentLesson = lessons.find((l) => l.id === selectedLessonId) ?? null;

  const uniqueDisciplines = useMemo(() => {
    const map = new Map<number, { id: number; name: string; description?: string | null; groups: Array<{ id: number; name: string }> }>();
    for (const item of dashRes.data?.disciplines ?? []) {
      const entry = map.get(item.discipline_id) ?? {
        id: item.discipline_id,
        name: item.discipline_name,
        description: item.discipline_description,
        groups: [],
      };
      if (!entry.groups.some((g) => g.id === item.group_id)) {
        entry.groups.push({ id: item.group_id, name: item.group_name });
      }
      map.set(item.discipline_id, entry);
    }
    return Array.from(map.values());
  }, [dashRes.data?.disciplines]);

  const pendingByDiscipline = useMemo(() => {
    const subs = (dashRes.data?.submissions ?? []).filter(
      (s) => s.review_status === "submitted" || s.review_status === "in_review",
    );
    const filtered = queueDiscFilter === "all" ? subs : subs.filter((s) => String(s.discipline_id) === queueDiscFilter);
    const map = new Map<number, { discipline_id: number; discipline_name: string; total: number; groups: Map<string, number> }>();
    for (const s of filtered) {
      const entry = map.get(s.discipline_id) ?? {
        discipline_id: s.discipline_id,
        discipline_name: s.discipline_name,
        total: 0,
        groups: new Map<string, number>(),
      };
      entry.total += 1;
      entry.groups.set(s.group_name, (entry.groups.get(s.group_name) ?? 0) + 1);
      map.set(s.discipline_id, entry);
    }
    return Array.from(map.values());
  }, [dashRes.data?.submissions, queueDiscFilter]);

  const markedCount = lessonStudents.filter((s) => s.status !== null).length;
  const presentCount = lessonStudents.filter((s) => s.status === "present").length;
  const absentCount = lessonStudents.filter((s) => s.status === "absent").length;
  const excusedCount = lessonStudents.filter((s) => s.status === "excused").length;

  function setStudentStatus(studentId: number, status: AttendanceValue) {
    setLessonStudents((prev) =>
      prev.map((st) => (st.student_id === studentId ? { ...st, status } : st)),
    );
  }

  async function saveCurrentLessonAttendance() {
    if (!selectedLessonId) return;
    const records = lessonStudents
      .filter((s): s is { student_id: number; full_name: string; status: AttendanceValue } => s.status !== null)
      .map((s) => ({ student_id: s.student_id, status: s.status }));
    if (records.length === 0) {
      setToast({ title: "Отметьте хотя бы одного студента", tone: "error" });
      return;
    }
    setSavingAtt(true);
    try {
      const res = await api.teacher.saveAttendance(selectedLessonId, records);
      setToast({
        title: "Посещаемость сохранена",
        subtitle: `Обновлено отметок: ${res.saved_count}`,
        tone: "success",
      });
    } catch (err) {
      setToast({
        title: "Ошибка сохранения",
        subtitle: err instanceof ApiError ? err.message : "Попробуйте снова",
        tone: "error",
      });
    } finally {
      setSavingAtt(false);
    }
  }

  async function markNotificationRead(id: number) {
    try {
      await api.notifications.markRead(id);
      await notifRes.reload();
    } catch {
      // ignore
    }
  }

  if (dashRes.loading) return <div className="state-box">Загружаем кабинет преподавателя…</div>;
  if (dashRes.error || !dashRes.data) return <div className="state-box state-error">{dashRes.error || "Ошибка загрузки"}</div>;

  const dash = dashRes.data;
  const totalPending = dash.counts.submitted + dash.counts.in_review;
  const notifications = notifRes.data?.items ?? dash.notifications ?? [];
  const unreadNotifs = notifRes.data?.unread_count ?? dash.unread_notifications_count ?? 0;

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Здравствуйте, {formatGreetingName(user?.full_name || "Преподаватель")}!</h1>
          <p className="muted">Очередь проверки работ, текущая пара и сводка по дисциплинам</p>
        </div>
        <div className="page-heading-actions">
          <span className="status-badge status-neutral" style={{ padding: "6px 12px", fontSize: 12 }}>
            {formatFullRussianDate()}
          </span>
        </div>
      </div>

      <div className="dashboard-grid">
        {/* 1. Расписание */}
        <section className="card dashboard-card">
          <div className="card-header">
            <div className="card-heading">
              <span className="card-icon"><CalendarDays size={16} /></span>
              <h2>Расписание</h2>
            </div>
            <Link to="/teacher/schedule" className="text-link">
              Всё <ArrowUpRight size={13} />
            </Link>
          </div>
          {dash.upcoming_lessons.length === 0 ? (
            <div className="empty-state"><strong>Ближайших занятий нет</strong></div>
          ) : (
            <div className="stack-list">
              {dash.upcoming_lessons.slice(0, 4).map((les, idx) => (
                <div key={les.id} className={`schedule-row${idx === 0 ? " schedule-row-current" : ""}`}>
                  <div className="schedule-time">
                    <strong>{formatTime(les.starts_at)}</strong>
                    <span>{formatShortDate(les.starts_at)}</span>
                  </div>
                  <div className="schedule-row-content">
                    <strong>{les.discipline_name}</strong>
                    <small>{les.group_name} · {les.topic}</small>
                  </div>
                  <span className="status-badge status-info">{getLessonTypeTag(les.topic)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 2. На проверку */}
        <section className="card dashboard-card">
          <div className="card-header">
            <div className="card-heading">
              <span className="card-icon icon-orange"><ClipboardCheck size={16} /></span>
              <h2>На проверку</h2>
              <span className="status-badge status-warning">{totalPending}</span>
            </div>
            <Link to="/teacher/submissions" className="text-link">
              Все <ArrowUpRight size={13} />
            </Link>
          </div>

          <div style={{ marginBottom: 10 }}>
            <select
              className="text-input"
              style={{ height: 34, padding: "0 10px", fontSize: 12 }}
              value={queueDiscFilter}
              onChange={(e) => setQueueDiscFilter(e.target.value)}
              aria-label="Фильтр по дисциплине"
            >
              <option value="all">Все дисциплины ({totalPending})</option>
              {uniqueDisciplines.map((d) => (
                <option key={d.id} value={String(d.id)}>{d.name}</option>
              ))}
            </select>
          </div>

          {pendingByDiscipline.length === 0 ? (
            <div className="empty-state">
              <strong>Очередь проверки пуста</strong>
              <span>Все присланные работы проверены.</span>
            </div>
          ) : (
            <div className="stack-list">
              {pendingByDiscipline.map((item) => (
                <Link
                  key={item.discipline_id}
                  to={`/teacher/submissions?discipline_id=${item.discipline_id}`}
                  className="teacher-queue-card"
                >
                  <div className="teacher-queue-head">
                    <strong style={{ fontSize: 13 }}>{item.discipline_name}</strong>
                    <span className="status-badge status-warning">
                      {item.total} <ArrowUpRight size={12} />
                    </span>
                  </div>
                  <div className="teacher-queue-pills">
                    {Array.from(item.groups.entries()).map(([gName, cnt]) => (
                      <span key={gName} className="status-badge status-neutral">
                        {gName} · {cnt}
                      </span>
                    ))}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* 3. Текущая пара (быстрая отметка посещаемости) */}
        <section className="card dashboard-card">
          <div className="card-header">
            <div className="card-heading">
              <span className="card-icon icon-green"><Users size={16} /></span>
              <h2>Текущая пара</h2>
              <span className="status-badge status-success">Идёт сейчас</span>
            </div>
            <Link to="/teacher/attendance" className="text-link">
              Журнал <ArrowUpRight size={13} />
            </Link>
          </div>

          {lessons.length === 0 ? (
            <div className="empty-state"><strong>Нет занятий для отметки</strong></div>
          ) : (
            <div className="current-lesson">
              <select
                className="text-input"
                style={{ height: 34, padding: "0 10px", fontSize: 12 }}
                value={selectedLessonId ?? ""}
                onChange={(e) => setSelectedLessonId(Number(e.target.value))}
                aria-label="Выбор занятия"
              >
                {lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.group_name} · {l.discipline_name} ({formatShortDate(l.starts_at)})
                  </option>
                ))}
              </select>

              <div className="inline-actions" style={{ justifyContent: "space-between", fontSize: 11 }}>
                <span className="muted">Отмечено {markedCount} из {lessonStudents.length}</span>
                <div className="inline-actions" style={{ gap: 6 }}>
                  <span className="status-badge status-success">+ {presentCount}</span>
                  <span className="status-badge status-danger">Н {absentCount}</span>
                  <span className="status-badge status-warning">У {excusedCount}</span>
                </div>
              </div>

              {loadingLesson ? (
                <div className="popover-empty">Загружаем список группы…</div>
              ) : (
                <div className="live-att-list">
                  {lessonStudents.map((st) => (
                    <div key={st.student_id} className="live-att-row">
                      <span>{formatShortFio(st.full_name)}</span>
                      <div className="live-att-btns">
                        <button
                          type="button"
                          className={`live-att-btn${st.status === "present" ? " active-present" : ""}`}
                          onClick={() => setStudentStatus(st.student_id, "present")}
                          title="Присутствовал"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          className={`live-att-btn${st.status === "absent" ? " active-absent" : ""}`}
                          onClick={() => setStudentStatus(st.student_id, "absent")}
                          title="Отсутствовал"
                        >
                          Н
                        </button>
                        <button
                          type="button"
                          className={`live-att-btn${st.status === "excused" ? " active-excused" : ""}`}
                          onClick={() => setStudentStatus(st.student_id, "excused")}
                          title="Уважительная причина"
                        >
                          У
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="inline-actions" style={{ justifyContent: "space-between", marginTop: 4 }}>
                <button type="button" className="button button-secondary button-small" onClick={() => setQrOpen(true)}>
                  <QrCode size={14} /> Открыть QR
                </button>
                <button
                  type="button"
                  className="button button-primary button-small"
                  disabled={savingAtt || !lessonStudents.length}
                  onClick={saveCurrentLessonAttendance}
                >
                  <Check size={14} /> {savingAtt ? "Сохраняем…" : "Сохранить"}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* 4. Дисциплины (span 2) */}
        <section className="card dashboard-card dashboard-span-2">
          <div className="card-header">
            <div className="card-heading">
              <span className="card-icon"><BookOpen size={16} /></span>
              <h2>Мои дисциплины</h2>
              <span className="card-badge">{uniqueDisciplines.length}</span>
            </div>
            <Link to="/teacher/disciplines" className="text-link">
              Все <ArrowUpRight size={13} />
            </Link>
          </div>
          {uniqueDisciplines.length === 0 ? (
            <div className="empty-state"><strong>Дисциплины пока не назначены</strong></div>
          ) : (
            <div className="discipline-grid">
              {uniqueDisciplines.map((d) => (
                <Link key={d.id} to={`/teacher/disciplines/${d.id}`} className="discipline-card">
                  <div className="discipline-card-top">
                    <span className="status-badge status-info">Курс</span>
                    <span className="semester-tag">Групп: {d.groups.length}</span>
                  </div>
                  <strong>{d.name}</strong>
                  <p>{d.description || "Управление заданиями, оценками и посещаемостью"}</p>
                  <div className="teacher-queue-pills" style={{ marginTop: "auto" }}>
                    {d.groups.map((g) => (
                      <span key={g.id} className="status-badge status-neutral">{g.name}</span>
                    ))}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* 5. Уведомления */}
        <section className="card dashboard-card">
          <div className="card-header">
            <div className="card-heading">
              <span className="card-icon"><Bell size={16} /></span>
              <h2>Уведомления</h2>
              {unreadNotifs > 0 && <span className="status-badge status-info">{unreadNotifs} новых</span>}
            </div>
          </div>
          {notifications.length === 0 ? (
            <div className="empty-state"><strong>Новых уведомлений нет</strong></div>
          ) : (
            <div className="stack-list">
              {notifications.slice(0, 4).map((n) => (
                <div
                  key={n.id}
                  className={`notification-row${n.is_read ? "" : " unread"}`}
                  style={{ cursor: n.is_read ? "default" : "pointer" }}
                  onClick={() => {
                    if (!n.is_read) void markNotificationRead(n.id);
                  }}
                >
                  <div className="list-row-main">
                    <strong>{n.title}</strong>
                    <small>{n.message}</small>
                  </div>
                  <div className="notification-time">
                    <span>{formatShortDate(n.created_at)}</span>
                    {!n.is_read && <span className="unread-dot" />}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <ModalDialog
        open={qrOpen}
        title="QR-код отметки посещаемости"
        subtitle={currentLesson ? `${currentLesson.discipline_name} · ${currentLesson.group_name}` : undefined}
        onClose={() => setQrOpen(false)}
      >
        <QrCodeCard
          code={`LESSON-${selectedLessonId ?? 0}`}
          caption="Покажите этот код студентам на экране аудитории для подтверждения присутствия на занятии."
        />
      </ModalDialog>

      <ToastBanner toast={toast} onClose={() => setToast(null)} />
    </>
  );
}

export function TeacherDisciplinesPage() {
  const res = useResource(() => api.teacher.disciplines(), []);
  const [query, setQuery] = useState("");

  const grouped = useMemo(() => {
    const map = new Map<number, { id: number; name: string; description?: string | null; groups: Array<{ id: number; name: string }> }>();
    for (const item of res.data ?? []) {
      const entry = map.get(item.discipline_id) ?? {
        id: item.discipline_id,
        name: item.discipline_name,
        description: item.discipline_description,
        groups: [],
      };
      if (!entry.groups.some((g) => g.id === item.group_id)) {
        entry.groups.push({ id: item.group_id, name: item.group_name });
      }
      map.set(item.discipline_id, entry);
    }
    const q = query.trim().toLocaleLowerCase("ru-RU");
    return Array.from(map.values()).filter((d) => !q || d.name.toLocaleLowerCase("ru-RU").includes(q));
  }, [res.data, query]);

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Мои дисциплины</h1>
          <p className="muted">Выберите дисциплину для работы с заданиями, журналами и материалами</p>
        </div>
        <input
          type="search"
          className="text-input"
          style={{ width: 240 }}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Поиск дисциплины…"
        />
      </div>

      {res.loading && <div className="state-box">Загружаем дисциплины…</div>}
      {res.error && <div className="state-box state-error">{res.error}</div>}
      {!res.loading && !res.error && (
        <div className="discipline-grid discipline-page-grid">
          {grouped.map((d) => (
            <Link key={d.id} to={`/teacher/disciplines/${d.id}`} className="discipline-card">
              <div className="discipline-card-top">
                <span className="status-badge status-info">Дисциплина</span>
                <span className="semester-tag">Групп: {d.groups.length}</span>
              </div>
              <strong>{d.name}</strong>
              <p>{d.description || "Рабочая программа дисциплины"}</p>
              <div className="teacher-queue-pills" style={{ marginTop: "auto" }}>
                {d.groups.map((g) => (
                  <span key={g.id} className="status-badge status-neutral">{g.name}</span>
                ))}
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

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
        <BrsBar score={student.total_score} maxScore={100} attendancePercent={student.attendance_percent} showThreshold height={8} />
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
  const detailRes = useResource(() => api.teacher.discipline(id), [id]);
  const [selectedGroupId, setSelectedGroupId] = useState<number | undefined>(undefined);
  const matrixRes = useResource(() => api.teacher.disciplineMatrix(id, selectedGroupId), [id, selectedGroupId]);
  const subsRes = useResource(() => api.teacher.submissions({ discipline_id: id }), [id]);

  const [tab, setTab] = useState<"overview" | "tasks" | "grades" | "attendance">("overview");
  const [taskFilter, setTaskFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [studentSearch, setStudentSearch] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);

  // Inline attendance matrix editing
  const [editingMatrix, setEditingMatrix] = useState(false);
  const [pendingCells, setPendingCells] = useState<Record<string, AttendanceValue>>({});
  const [savingMatrix, setSavingMatrix] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  // Study material upload form
  const [matTitle, setMatTitle] = useState("");
  const [matDesc, setMatDesc] = useState("");
  const [matUrl, setMatUrl] = useState("");
  const [matFile, setMatFile] = useState<File | null>(null);
  const [uploadingMat, setUploadingMat] = useState(false);
  const [toast, setToast] = useState<{ title: string; subtitle?: string; tone?: "success" | "error" } | null>(null);

  useEffect(() => {
    if (!selectedGroupId && detailRes.data?.groups?.length) {
      setSelectedGroupId(detailRes.data.groups[0].id);
    }
  }, [detailRes.data?.groups, selectedGroupId]);

  const selectedStudent = useMemo(
    () => (matrixRes.data?.students ?? []).find((s) => s.student_id === selectedStudentId) ?? null,
    [matrixRes.data?.students, selectedStudentId],
  );

  const filteredSubs = useMemo(() => {
    const q = studentSearch.trim().toLocaleLowerCase("ru-RU");
    return (subsRes.data ?? []).filter((s) => {
      if (selectedGroupId && s.group_id !== selectedGroupId) return false;
      if (taskFilter !== "all" && String(s.task_id) !== taskFilter) return false;
      if (statusFilter !== "all" && s.review_status !== statusFilter) return false;
      if (q && !s.student_name.toLocaleLowerCase("ru-RU").includes(q)) return false;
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
        Array.from(byLesson.entries()).map(([lId, records]) => api.teacher.saveAttendance(lId, records)),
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

  async function handleUploadMaterial(e: FormEvent) {
    e.preventDefault();
    if (!matTitle.trim()) return;
    setUploadingMat(true);
    try {
      await api.materials.create({
        discipline_id: id,
        title: matTitle.trim(),
        description: matDesc.trim() || undefined,
        external_url: matUrl.trim() || undefined,
        file: matFile,
      });
      setMatTitle("");
      setMatDesc("");
      setMatUrl("");
      setMatFile(null);
      await detailRes.reload();
      setToast({ title: "Материал добавлен", tone: "success" });
    } catch (err) {
      setToast({ title: "Ошибка загрузки", subtitle: err instanceof ApiError ? err.message : "Не удалось добавить материал", tone: "error" });
    } finally {
      setUploadingMat(false);
    }
  }

  async function handleDeleteMaterial(matId: number) {
    try {
      await api.materials.delete(matId);
      await detailRes.reload();
      setToast({ title: "Материал удалён", tone: "success" });
    } catch (err) {
      setToast({ title: "Ошибка удаления", subtitle: err instanceof ApiError ? err.message : "Попробуйте снова", tone: "error" });
    }
  }

  if (detailRes.loading) return <div className="state-box">Загружаем дисциплину…</div>;
  if (detailRes.error || !detailRes.data) return <div className="state-box state-error">{detailRes.error || "Дисциплина не найдена"}</div>;

  const detail = detailRes.data;
  const matrix = matrixRes.data;

  return (
    <>
      <div className="back-link-row">
        <Link to="/teacher/disciplines"><ArrowLeft size={14} /> К списку дисциплин</Link>
      </div>

      <div className="page-heading">
        <div>
          <h1>{detail.discipline.name}</h1>
          {detail.discipline.description && <p className="muted">{detail.discipline.description}</p>}
        </div>
        {detail.groups.length > 0 && (
          <div className="page-heading-actions">
            <select
              className="text-input"
              style={{ width: 190, height: 36, padding: "0 10px" }}
              value={selectedGroupId ?? ""}
              onChange={(e) => {
                setSelectedGroupId(Number(e.target.value));
                setSelectedStudentId(null);
                setPendingCells({});
              }}
              aria-label="Выбор учебной группы"
            >
              {detail.groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="tabs-row" role="tablist">
        {[
          { key: "overview", label: "Обзор" },
          { key: "tasks", label: `Учебные работы (${detail.tasks.length})` },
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
      </div>

      {tab === "overview" && (
        <div className="content-grid two-column">
          <div className="form-stack">
            <section className="card">
              <div className="card-header">
                <div className="card-heading"><h2>Работы по дисциплине</h2></div>
                <span className="card-badge">{detail.tasks.length}</span>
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
                        setTaskFilter(String(t.id));
                        setTab("tasks");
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
                        <span className="status-badge status-success">{t.reviewed_count ?? 0} проверено</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="card">
              <div className="card-header">
                <div className="card-heading"><h2>Учебные материалы</h2></div>
                <span className="card-badge">{detail.materials.length}</span>
              </div>
              <form className="form-stack" style={{ marginBottom: 14 }} onSubmit={handleUploadMaterial}>
                <div className="inline-actions">
                  <input
                    type="text"
                    className="text-input"
                    style={{ flex: 1 }}
                    value={matTitle}
                    onChange={(e) => setMatTitle(e.target.value)}
                    placeholder="Название материала (например, Лекция 4)"
                    required
                  />
                  <input
                    type="url"
                    className="text-input"
                    style={{ flex: 1 }}
                    value={matUrl}
                    onChange={(e) => setMatUrl(e.target.value)}
                    placeholder="Внешняя ссылка (необязательно)"
                  />
                </div>
                <div className="inline-actions">
                  <input
                    type="text"
                    className="text-input"
                    style={{ flex: 1 }}
                    value={matDesc}
                    onChange={(e) => setMatDesc(e.target.value)}
                    placeholder="Краткое описание"
                  />
                  <label className="button button-secondary button-small" style={{ cursor: "pointer" }}>
                    <Upload size={14} /> {matFile ? matFile.name : "Файл"}
                    <input type="file" style={{ display: "none" }} onChange={(e) => setMatFile(e.target.files?.[0] ?? null)} />
                  </label>
                  <button type="submit" className="button button-primary button-small" disabled={uploadingMat}>
                    <Plus size={14} /> {uploadingMat ? "Загружаем…" : "Добавить"}
                  </button>
                </div>
              </form>

              {detail.materials.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>Материалы пока не добавлены.</p>
              ) : (
                <div className="stack-list">
                  {detail.materials.map((m) => (
                    <div key={m.id} className="list-row">
                      <span className="list-icon icon-violet"><FileText size={15} /></span>
                      <div className="list-row-main">
                        <strong>{m.title}</strong>
                        <small>{m.description || m.file_name || m.external_url || "Материал"}</small>
                      </div>
                      <div className="inline-actions">
                        {m.file_url && (
                          <button
                            type="button"
                            className="button button-quiet button-small"
                            onClick={() => downloadProtectedFile(m.file_url!, m.file_name ?? undefined)}
                          >
                            <Download size={13} />
                          </button>
                        )}
                        {m.external_url && (
                          <a href={m.external_url} target="_blank" rel="noreferrer" className="button button-quiet button-small">
                            <ExternalLink size={13} />
                          </a>
                        )}
                        <button
                          type="button"
                          className="icon-button"
                          onClick={() => handleDeleteMaterial(m.id)}
                          aria-label="Удалить материал"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <section className="card">
            <div className="card-header">
              <div className="card-heading"><h2>Сводка по группам</h2></div>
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
                  {detail.groups.map((g) => (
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
        </div>
      )}

      {tab === "tasks" && (
        <section className="card">
          <div className="teacher-filter-bar" style={{ marginBottom: 14 }}>
            <label>
              Работа
              <select value={taskFilter} onChange={(e) => setTaskFilter(e.target.value)}>
                <option value="all">Все работы</option>
                {detail.tasks.map((t) => (
                  <option key={t.id} value={String(t.id)}>{t.title}</option>
                ))}
              </select>
            </label>
            <label>
              Статус
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">Любой статус</option>
                <option value="submitted">Отправлена</option>
                <option value="in_review">На проверке</option>
                <option value="revision_requested">На доработку</option>
                <option value="reviewed">Проверена</option>
              </select>
            </label>
            <label>
              Студент
              <input
                type="search"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Поиск по ФИО…"
              />
            </label>
            <span className="toolbar-caption">Найдено: {filteredSubs.length}</span>
          </div>

          {filteredSubs.length === 0 ? (
            <div className="empty-state"><strong>Ответов студентов по выбранным фильтрам нет</strong></div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ФИО студента</th>
                    <th>Работа</th>
                    <th>Вложение</th>
                    <th>Статус</th>
                    <th>Балл</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSubs.map((s) => (
                    <tr key={s.id}>
                      <td><strong>{s.student_name}</strong></td>
                      <td>{s.task_title}</td>
                      <td>
                        {s.file_name ? (
                          <span className="status-badge status-neutral">{s.file_name}</span>
                        ) : (
                          <span className="muted">Текст</span>
                        )}
                      </td>
                      <td><span className={reviewBadgeClass(s.review_status)}>{getReviewLabel(s.review_status)}</span></td>
                      <td><strong>{s.score != null ? `${s.score} / ${s.max_score ?? 100}` : "—"}</strong></td>
                      <td style={{ textAlign: "right" }}>
                        <Link to={`/teacher/submissions/${s.id}`} className="button button-secondary button-small">
                          Проверить
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === "grades" && (
        <div className={`matrix-layout${selectedStudent ? " with-drawer" : ""}`}>
          <section className="card">
            <div className="card-header">
              <div className="card-heading"><h2>Журнал оценок</h2></div>
              <span className="muted" style={{ fontSize: 11 }}>Нажмите на студента, чтобы открыть карточку</span>
            </div>
            {matrixRes.loading ? (
              <div className="state-box">Загружаем журнал оценок…</div>
            ) : !matrix || matrix.students.length === 0 ? (
              <div className="empty-state"><strong>Студентов в выбранной группе нет</strong></div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>ФИО студента</th>
                      <th>ТК</th>
                      <th>Посещ.</th>
                      {matrix.tasks.map((t, idx) => (
                        <th key={t.id} title={`${t.title} (макс. ${t.max_score})`} style={{ textAlign: "center" }}>
                          Р{idx + 1}
                        </th>
                      ))}
                      <th style={{ textAlign: "right" }}>БРС</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matrix.students.map((st) => (
                      <tr
                        key={st.student_id}
                        className={`matrix-row-clickable${selectedStudentId === st.student_id ? " matrix-row-selected" : ""}`}
                        onClick={() => setSelectedStudentId(st.student_id)}
                      >
                        <td><strong>{formatShortFio(st.full_name)}</strong></td>
                        <td>{st.tk_score}</td>
                        <td>{st.attendance_score}</td>
                        {matrix.tasks.map((t) => {
                          const cell = st.grades_by_task[String(t.id)];
                          return (
                            <td key={t.id} style={{ textAlign: "center" }}>
                              {cell?.submission_id ? (
                                <Link
                                  to={`/teacher/submissions/${cell.submission_id}`}
                                  onClick={(e) => e.stopPropagation()}
                                  className={reviewBadgeClass(cell.review_status)}
                                >
                                  {cell.score != null ? cell.score : "•"}
                                </Link>
                              ) : (
                                <span className="muted">—</span>
                              )}
                            </td>
                          );
                        })}
                        <td style={{ textAlign: "right" }}>
                          <span className={`status-badge ${st.total_score >= 40 ? "status-success" : "status-danger"}`}>
                            {st.total_score}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {selectedStudent && (
            <StudentDrawerCard student={selectedStudent} onClose={() => setSelectedStudentId(null)} />
          )}
        </div>
      )}

      {tab === "attendance" && (
        <div className={`matrix-layout${selectedStudent ? " with-drawer" : ""}`}>
          <section className="card">
            <div className="card-header">
              <div className="card-heading"><h2>Журнал посещаемости</h2></div>
              <div className="inline-actions">
                <button type="button" className="button button-secondary button-small" onClick={() => setQrOpen(true)}>
                  <QrCode size={14} /> Открыть QR
                </button>
                {editingMatrix ? (
                  <>
                    <button
                      type="button"
                      className="button button-quiet button-small"
                      onClick={() => {
                        setEditingMatrix(false);
                        setPendingCells({});
                      }}
                    >
                      Отмена
                    </button>
                    <button
                      type="button"
                      className="button button-primary button-small"
                      disabled={savingMatrix}
                      onClick={saveMatrixAttendance}
                    >
                      <Save size={14} /> {savingMatrix ? "Сохраняем…" : "Сохранить"}
                    </button>
                  </>
                ) : (
                  <button type="button" className="button button-primary button-small" onClick={() => setEditingMatrix(true)}>
                    <Edit3 size={14} /> Редактировать
                  </button>
                )}
              </div>
            </div>

            {editingMatrix && (
              <div className="notice notice-info">
                Нажимайте на ячейки, чтобы переключать статус: <strong>+</strong> (был) → <strong>Н</strong> (отсутствовал) → <strong>У</strong> (уважительная причина), затем нажмите «Сохранить».
              </div>
            )}

            {matrixRes.loading ? (
              <div className="state-box">Загружаем журнал посещаемости…</div>
            ) : !matrix || matrix.students.length === 0 ? (
              <div className="empty-state"><strong>Данных о посещаемости нет</strong></div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>ФИО студента</th>
                      {matrix.lessons.map((l) => (
                        <th key={l.id} title={l.topic} style={{ textAlign: "center" }}>
                          {formatNumericDayMonth(l.starts_at)}
                        </th>
                      ))}
                      <th style={{ textAlign: "right" }}>Всего</th>
                      <th style={{ textAlign: "right" }}>Пос., %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matrix.students.map((st) => (
                      <tr
                        key={st.student_id}
                        className={`matrix-row-clickable${selectedStudentId === st.student_id ? " matrix-row-selected" : ""}`}
                        onClick={() => setSelectedStudentId(st.student_id)}
                      >
                        <td><strong>{formatShortFio(st.full_name)}</strong></td>
                        {matrix.lessons.map((l) => {
                          const key = `${st.student_id}:${l.id}`;
                          const effective = pendingCells[key] ?? st.attendance_by_lesson[String(l.id)] ?? null;
                          return (
                            <td key={l.id} style={{ textAlign: "center" }}>
                              {editingMatrix ? (
                                <button
                                  type="button"
                                  style={{ background: "none", border: 0, padding: 0, cursor: "pointer" }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    cycleCell(st.student_id, l.id, effective);
                                  }}
                                >
                                  <AttendanceChip status={effective} size="sm" />
                                </button>
                              ) : (
                                <AttendanceChip status={effective} size="sm" />
                              )}
                            </td>
                          );
                        })}
                        <td style={{ textAlign: "right" }}>{st.attendance_present}/{st.attendance_total}</td>
                        <td style={{ textAlign: "right", fontWeight: 650 }}>{st.attendance_percent}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {selectedStudent && (
            <StudentDrawerCard student={selectedStudent} onClose={() => setSelectedStudentId(null)} />
          )}
        </div>
      )}

      <ModalDialog
        open={qrOpen}
        title="QR-код отметки посещаемости"
        subtitle={detail.discipline.name}
        onClose={() => setQrOpen(false)}
      >
        <QrCodeCard
          code={`DISC-${detail.discipline.id}-GRP-${selectedGroupId ?? 0}`}
          caption="Отсканируйте код для быстрой отметки присутствия студентов на текущем занятии."
        />
      </ModalDialog>

      <ToastBanner toast={toast} onClose={() => setToast(null)} />
    </>
  );
}

export function TeacherSubmissionsPage() {
  const [params] = useSearchParams();
  const [disciplineId, setDisciplineId] = useState<string>(params.get("discipline_id") ?? "");
  const [groupId, setGroupId] = useState<string>(params.get("group_id") ?? "");
  const [reviewStatus, setReviewStatus] = useState<string>(params.get("review_status") ?? "");

  const dashRes = useResource(
    () =>
      api.teacher.dashboard({
        discipline_id: disciplineId ? Number(disciplineId) : undefined,
        group_id: groupId ? Number(groupId) : undefined,
        review_status: reviewStatus || undefined,
      }),
    [disciplineId, groupId, reviewStatus],
  );

  const disciplines = useMemo(() => {
    const map = new Map<number, string>();
    (dashRes.data?.disciplines ?? []).forEach((d) => map.set(d.discipline_id, d.discipline_name));
    return Array.from(map.entries());
  }, [dashRes.data?.disciplines]);

  const groups = useMemo(() => {
    const map = new Map<number, string>();
    (dashRes.data?.disciplines ?? []).forEach((d) => map.set(d.group_id, d.group_name));
    return Array.from(map.entries());
  }, [dashRes.data?.disciplines]);

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Работы на проверку</h1>
          <p className="muted">Очередь отправленных студентами работ с фильтрами по дисциплине, группе и статусу</p>
        </div>
      </div>

      <div className="teacher-filter-bar">
        <label>
          Дисциплина
          <select value={disciplineId} onChange={(e) => setDisciplineId(e.target.value)}>
            <option value="">Все дисциплины</option>
            {disciplines.map(([id, name]) => (
              <option key={id} value={String(id)}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Группа
          <select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">Все группы</option>
            {groups.map(([id, name]) => (
              <option key={id} value={String(id)}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Статус
          <select value={reviewStatus} onChange={(e) => setReviewStatus(e.target.value)}>
            <option value="">Все статусы</option>
            <option value="submitted">Отправлена</option>
            <option value="in_review">На проверке</option>
            <option value="revision_requested">На доработку</option>
            <option value="reviewed">Проверена</option>
          </select>
        </label>
        <span className="toolbar-caption">Всего: {dashRes.data?.submissions.length ?? 0}</span>
      </div>

      {dashRes.loading && <div className="state-box">Загружаем очередь работ…</div>}
      {dashRes.error && <div className="state-box state-error">{dashRes.error}</div>}
      {!dashRes.loading && !dashRes.error && dashRes.data && (
        <section className="card">
          {dashRes.data.submissions.length === 0 ? (
            <div className="empty-state"><strong>Работ по выбранным фильтрам нет</strong></div>
          ) : (
            <div className="stack-list">
              {dashRes.data.submissions.map((s) => (
                <Link key={s.id} to={`/teacher/submissions/${s.id}`} className="list-row">
                  <AvatarSquare name={s.student_name} size="sm" tone="blue" />
                  <div className="list-row-main">
                    <strong>{s.task_title} · {s.student_name}</strong>
                    <small>{s.discipline_name} · {s.group_name} · {formatDateTime(s.submitted_at)}</small>
                  </div>
                  <div className="list-row-meta">
                    <span className={reviewBadgeClass(s.review_status)}>{getReviewLabel(s.review_status)}</span>
                    {s.score != null && <strong>{s.score} / {s.max_score ?? 100}</strong>}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}

export function TeacherSubmissionPage() {
  const { submissionId } = useParams();
  const id = Number(submissionId);
  const res = useResource(() => api.teacher.submission(id), [id]);

  const [score, setScore] = useState<string>("");
  const [comment, setComment] = useState<string>("");
  const [commentTab, setCommentTab] = useState<"edit" | "preview">("edit");
  const [chatText, setChatText] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ title: string; subtitle?: string; tone?: "success" | "error" } | null>(null);

  useEffect(() => {
    if (res.data) {
      setScore(res.data.score != null ? String(res.data.score) : "");
      setComment(res.data.grade_comment ?? "");
    }
  }, [res.data?.id, res.data?.score, res.data?.grade_comment]);

  async function submitReview(status: "in_review" | "reviewed" | "revision_requested") {
    if (!res.data) return;
    setBusy(true);
    try {
      const parsedScore = score.trim() === "" ? null : Number(score);
      if (status === "reviewed" && (parsedScore === null || Number.isNaN(parsedScore))) {
        setToast({ title: "Укажите балл", subtitle: "Для принятия работы необходимо выставить оценку", tone: "error" });
        setBusy(false);
        return;
      }
      await api.teacher.reviewSubmission(id, {
        review_status: status,
        score: status === "reviewed" ? parsedScore : undefined,
        comment: comment.trim() || undefined,
      });
      await res.reload();
      setToast({
        title: status === "reviewed" ? "Работа принята" : status === "revision_requested" ? "Отправлено на доработку" : "Статус обновлён",
        tone: "success",
      });
    } catch (err) {
      setToast({ title: "Ошибка проверки", subtitle: err instanceof ApiError ? err.message : "Попробуйте снова", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function sendComment(e: FormEvent) {
    e.preventDefault();
    if (!chatText.trim()) return;
    try {
      await api.submissions.addComment(id, chatText.trim());
      setChatText("");
      await res.reload();
    } catch (err) {
      setToast({ title: "Ошибка", subtitle: err instanceof ApiError ? err.message : "Не удалось отправить комментарий", tone: "error" });
    }
  }

  if (res.loading) return <div className="state-box">Загружаем работу студента…</div>;
  if (res.error || !res.data) return <div className="state-box state-error">{res.error || "Работа не найдена"}</div>;

  const sub = res.data;

  return (
    <>
      <div className="back-link-row">
        <Link to="/teacher/submissions"><ArrowLeft size={14} /> К списку работ</Link>
      </div>

      <div className="page-heading">
        <div>
          <h1>{sub.task_title}</h1>
          <p className="muted">{sub.discipline_name} · {sub.group_name}</p>
        </div>
        <span className={reviewBadgeClass(sub.review_status)}>{getReviewLabel(sub.review_status)}</span>
      </div>

      <div className="content-grid task-detail-grid">
        <div className="form-stack">
          <section className="card task-description">
            <div className="card-header"><div className="card-heading"><h2>Задание</h2></div></div>
            <p>{sub.task_description || "Описание задания отсутствует."}</p>
          </section>

          <section className="card">
            <div className="card-header">
              <div className="card-heading"><h2>Ответ студента</h2></div>
              <span className="card-badge">Попытка #{sub.attempt_number ?? 1}</span>
            </div>
            {sub.text_answer && (
              <div className="text-answer-box">
                <MarkdownPreview text={sub.text_answer} />
              </div>
            )}
            {sub.file_name && sub.file_url && (
              <div className="file-selected">
                <FileText size={16} />
                <div>
                  <strong>{sub.file_name}</strong>
                  <small>Отправлено {formatDateTime(sub.submitted_at)}</small>
                </div>
                <button
                  type="button"
                  className="button button-secondary button-small"
                  onClick={() => downloadProtectedFile(sub.file_url!, sub.file_name ?? undefined)}
                >
                  <Download size={14} /> Скачать
                </button>
              </div>
            )}
            {!sub.text_answer && !sub.file_name && <p className="muted">Вложения отсутствуют.</p>}
          </section>

          {(sub.attempts?.length ?? 0) > 0 && (
            <section className="card">
              <div className="card-header">
                <div className="card-heading"><h2>История попыток</h2></div>
                <span className="card-badge">{sub.attempts?.length}</span>
              </div>
              <div className="stack-list">
                {sub.attempts?.map((a) => (
                  <div key={a.id} className="attempt-card">
                    <div className="attempt-head">
                      <strong>Попытка #{a.attempt_number}</strong>
                      <span className="muted">{formatDateTime(a.submitted_at)}</span>
                    </div>
                    {a.text_answer && <p className="attempt-text">{a.text_answer}</p>}
                    {a.file_name && a.file_url && (
                      <button
                        type="button"
                        className="button button-quiet button-small"
                        style={{ alignSelf: "flex-start" }}
                        onClick={() => downloadProtectedFile(a.file_url!, a.file_name ?? undefined)}
                      >
                        <Download size={13} /> {a.file_name}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="card">
            <div className="card-header"><div className="card-heading"><h2>Комментарии</h2></div></div>
            {(sub.comments?.length ?? 0) === 0 ? (
              <p className="muted" style={{ marginTop: 0 }}>Комментариев пока нет.</p>
            ) : (
              <div className="comments-list">
                {sub.comments?.map((c) => (
                  <div key={c.id} className={`comment-bubble${c.author_role === "teacher" ? " teacher" : ""}`}>
                    <div className="comment-meta">
                      <strong>{c.author_name}</strong>
                      <span className="status-badge status-neutral">
                        {c.author_role === "teacher" ? "Преподаватель" : "Студент"}
                      </span>
                      <small>{formatDateTime(c.created_at)}</small>
                    </div>
                    <p>{c.content}</p>
                  </div>
                ))}
              </div>
            )}
            <form className="comment-form" onSubmit={sendComment}>
              <input
                type="text"
                className="text-input"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Добавить комментарий к работе…"
              />
              <button type="submit" className="button button-primary button-small">
                <Send size={13} />
              </button>
            </form>
          </section>
        </div>

        <div className="form-stack">
          <section className="card">
            <div className="submission-student" style={{ marginBottom: 0 }}>
              <AvatarSquare name={sub.student_name} size="md" tone="blue" />
              <div>
                <strong>{sub.student_name}</strong>
                <small>{sub.group_name}</small>
              </div>
              <span className="status-badge status-info" style={{ marginLeft: "auto" }}>Студент</span>
            </div>
          </section>

          <section className="card">
            <div className="card-header"><div className="card-heading"><h2>Сведения о работе</h2></div></div>
            <div className="stats-list">
              <div><span>Отправлено</span><strong>{formatDateTime(sub.submitted_at)}</strong></div>
              <div><span>Дедлайн</span><strong>{formatDateTime(sub.deadline)}</strong></div>
              <div><span>Максимум</span><strong>{sub.max_score ?? 100} баллов</strong></div>
            </div>
          </section>

          <section className="card">
            <div className="card-header"><div className="card-heading"><h2>Проверка работы</h2></div></div>
            <div className="form-stack">
              <label className="field-label">
                Балл (0 — {sub.max_score ?? 100})
                <input
                  type="number"
                  min={0}
                  max={sub.max_score ?? 100}
                  step="0.5"
                  value={score}
                  onChange={(e) => setScore(e.target.value)}
                  placeholder="Например, 90"
                />
              </label>

              <div>
                <div className="md-tabs">
                  <button type="button" className={commentTab === "edit" ? "active" : ""} onClick={() => setCommentTab("edit")}>
                    Текст
                  </button>
                  <button type="button" className={commentTab === "preview" ? "active" : ""} onClick={() => setCommentTab("preview")}>
                    Предпросмотр
                  </button>
                </div>
                {commentTab === "edit" ? (
                  <textarea
                    className="textarea-input"
                    rows={4}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Отзыв или замечания по работе (поддерживается Markdown)…"
                  />
                ) : (
                  <MarkdownPreview text={comment} />
                )}
              </div>

              <button
                type="button"
                className="button button-primary button-wide"
                disabled={busy}
                onClick={() => submitReview("reviewed")}
              >
                <CheckCircle2 size={15} /> Принять работу
              </button>
              <button
                type="button"
                className="button button-secondary button-wide"
                disabled={busy}
                onClick={() => submitReview("revision_requested")}
              >
                <RotateCcw size={15} /> На доработку
              </button>
              <button
                type="button"
                className="button button-quiet button-wide"
                disabled={busy}
                onClick={() => submitReview("in_review")}
              >
                <Clock size={15} /> Взять на проверку
              </button>
            </div>
          </section>
        </div>
      </div>

      <ToastBanner toast={toast} onClose={() => setToast(null)} />
    </>
  );
}

export function TeacherAttendancePage() {
  const optRes = useResource(() => api.teacher.attendanceOptions(), []);
  const [lessonId, setLessonId] = useState<number | null>(null);
  const [students, setStudents] = useState<Array<{ student_id: number; full_name: string; status: AttendanceValue | null }>>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [toast, setToast] = useState<{ title: string; subtitle?: string; tone?: "success" | "error" } | null>(null);

  const lessons = optRes.data?.lessons ?? [];

  useEffect(() => {
    if (!lessonId && lessons.length > 0) setLessonId(lessons[0].id);
  }, [lessons, lessonId]);

  useEffect(() => {
    if (!lessonId) return;
    setLoading(true);
    api.teacher
      .lessonAttendance(lessonId)
      .then((res) => setStudents(res.students))
      .catch(() => setStudents([]))
      .finally(() => setLoading(false));
  }, [lessonId]);

  async function save() {
    if (!lessonId) return;
    const records = students
      .filter((s): s is { student_id: number; full_name: string; status: AttendanceValue } => s.status !== null)
      .map((s) => ({ student_id: s.student_id, status: s.status }));
    if (records.length === 0) return;
    setSaving(true);
    try {
      const r = await api.teacher.saveAttendance(lessonId, records);
      setToast({ title: "Посещаемость сохранена", subtitle: `Сохранено записей: ${r.saved_count}`, tone: "success" });
    } catch (err) {
      setToast({ title: "Ошибка", subtitle: err instanceof ApiError ? err.message : "Не удалось сохранить", tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Посещаемость</h1>
          <p className="muted">Отметка присутствия студентов на занятиях (+, Н, У)</p>
        </div>
        <button type="button" className="button button-secondary" onClick={() => setQrOpen(true)}>
          <QrCode size={15} /> Открыть QR
        </button>
      </div>

      {optRes.loading && <div className="state-box">Загружаем занятия…</div>}
      {optRes.error && <div className="state-box state-error">{optRes.error}</div>}
      {!optRes.loading && !optRes.error && (
        <section className="card">
          <div className="attendance-toolbar inline-actions" style={{ marginBottom: 14, justifyContent: "space-between" }}>
            <select
              className="text-input"
              style={{ maxWidth: 460 }}
              value={lessonId ?? ""}
              onChange={(e) => setLessonId(Number(e.target.value))}
            >
              {lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {formatDateTime(l.starts_at)} · {l.group_name} · {l.discipline_name} — {l.topic}
                </option>
              ))}
            </select>
            <button type="button" className="button button-primary" disabled={saving || !students.length} onClick={save}>
              <Save size={14} /> {saving ? "Сохраняем…" : "Сохранить отметки"}
            </button>
          </div>

          {loading ? (
            <div className="state-box">Загружаем список студентов…</div>
          ) : (
            <div className="attendance-editor-list">
              {students.map((st) => (
                <div key={st.student_id} className="attendance-editor-row">
                  <AvatarSquare name={st.full_name} size="sm" tone="blue" />
                  <div className="attendance-student-name">
                    <strong>{st.full_name}</strong>
                    <small>{getAttendanceLabel(st.status)}</small>
                  </div>
                  <div className="attendance-actions">
                    <button
                      type="button"
                      className={`attendance-button${st.status === "present" ? " selected present" : ""}`}
                      onClick={() => setStudents((prev) => prev.map((x) => (x.student_id === st.student_id ? { ...x, status: "present" } : x)))}
                    >
                      +
                    </button>
                    <button
                      type="button"
                      className={`attendance-button${st.status === "absent" ? " selected absent" : ""}`}
                      onClick={() => setStudents((prev) => prev.map((x) => (x.student_id === st.student_id ? { ...x, status: "absent" } : x)))}
                    >
                      Н
                    </button>
                    <button
                      type="button"
                      className={`attendance-button${st.status === "excused" ? " selected excused" : ""}`}
                      onClick={() => setStudents((prev) => prev.map((x) => (x.student_id === st.student_id ? { ...x, status: "excused" } : x)))}
                    >
                      У
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <ModalDialog open={qrOpen} title="QR-код занятия" onClose={() => setQrOpen(false)}>
        <QrCodeCard code={`LESSON-${lessonId ?? 0}`} caption="Покажите код студентам для подтверждения присутствия." />
      </ModalDialog>
      <ToastBanner toast={toast} onClose={() => setToast(null)} />
    </>
  );
}

export function TeacherJournalPage() {
  const optRes = useResource(() => api.teacher.attendanceOptions(), []);
  const [groupId, setGroupId] = useState<number | null>(null);
  const groups = optRes.data?.groups ?? [];

  useEffect(() => {
    if (!groupId && groups.length > 0) setGroupId(groups[0].id);
  }, [groups, groupId]);

  const journalRes = useResource(
    () => (groupId ? api.teacher.groupJournal(groupId) : Promise.resolve(null)),
    [groupId],
  );

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Журнал группы</h1>
          <p className="muted">Сводная таблица работ, оценок и посещаемости по учебной группе</p>
        </div>
        <select
          className="text-input"
          style={{ width: 200 }}
          value={groupId ?? ""}
          onChange={(e) => setGroupId(Number(e.target.value))}
        >
          {groups.map((g) => (
            <option key={g.id} value={g.id}>{g.name}</option>
          ))}
        </select>
      </div>

      {journalRes.loading && <div className="state-box">Загружаем журнал группы…</div>}
      {journalRes.error && <div className="state-box state-error">{journalRes.error}</div>}
      {!journalRes.loading && !journalRes.error && journalRes.data && (
        <section className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Студент</th>
                  <th>Оценки</th>
                  <th>Посещаемость</th>
                  <th>Работы</th>
                </tr>
              </thead>
              <tbody>
                {journalRes.data.students.map((st) => (
                  <tr key={st.student_id}>
                    <td><strong>{st.student_name}</strong></td>
                    <td>
                      {st.grades.length === 0 ? (
                        <span className="muted">Нет оценок</span>
                      ) : (
                        <div className="journal-chips">
                          {st.grades.map((g) => (
                            <span key={g.id} className="status-badge status-success" title={g.task_title}>
                              {g.score} б.
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td>
                      <div className="journal-chips">
                        {st.attendance.slice(0, 8).map((a, idx) => (
                          <AttendanceChip key={idx} status={a.status} size="sm" title={`${formatShortDate(a.starts_at)} — ${a.lesson_topic}`} />
                        ))}
                      </div>
                    </td>
                    <td>
                      <div className="journal-chips">
                        {st.submissions.map((s) => (
                          <Link key={s.id} to={`/teacher/submissions/${s.id}`} className={reviewBadgeClass(s.review_status)}>
                            {getReviewLabel(s.review_status)}
                          </Link>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

export function TeacherSchedulePage() {
  const res = useResource(() => api.schedule(), []);
  const days = useMemo(() => groupScheduleByDay(res.data ?? []), [res.data]);

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Расписание преподавателя</h1>
          <p className="muted">Ваши лекции, практические и лабораторные занятия</p>
        </div>
      </div>

      {res.loading && <div className="state-box">Загружаем расписание…</div>}
      {res.error && <div className="state-box state-error">{res.error}</div>}
      {!res.loading && !res.error && (
        <div className="schedule-days">
          {days.length === 0 ? (
            <section className="card"><div className="empty-state"><strong>Занятий в расписании нет</strong></div></section>
          ) : (
            days.map(([day, lessons]) => (
              <section key={day} className="card">
                <div className="card-header">
                  <div className="card-heading"><h2>{day.charAt(0).toLocaleUpperCase("ru-RU") + day.slice(1)}</h2></div>
                  <span className="card-badge">{lessons.length} пар</span>
                </div>
                {lessons.map((les) => (
                  <Link key={les.id} to={`/teacher/disciplines/${les.discipline_id}`} className="schedule-row">
                    <div className="schedule-time">
                      <strong>{formatTime(les.starts_at)}</strong>
                      <small>{formatTimeRange(les.starts_at)}</small>
                    </div>
                    <div className="schedule-row-content">
                      <strong>{les.discipline_name}</strong>
                      <small>{les.group_name ? `${les.group_name} · ` : ""}{les.topic}</small>
                    </div>
                    <span className="status-badge status-info">{getLessonTypeTag(les.topic)}</span>
                  </Link>
                ))}
              </section>
            ))
          )}
        </div>
      )}
    </>
  );
}
