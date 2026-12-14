import { useState } from "react";
import type { FormEvent } from "react";
import { BookOpen, CalendarDays, ClipboardList, Link2, Plus, ShieldCheck, Trash2, UserPlus, Users } from "lucide-react";
import { api } from "../../lib/api";
import { useAsyncData } from "../../lib/hooks";
import type { AcademicEvent, InvitationCreated } from "../../lib/types";
import { Card } from "../../components/ui/Card";
import { EmptyState, ErrorState, LoadingState } from "../../components/ui/feedback";
import { formatDateTime, getEventTypeLabel, getRoleLabel } from "../../lib/format";

function PageHeading({ title, description }: { title: string; description?: string }) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {description && <p className="muted">{description}</p>}
      </div>
    </div>
  );
}

export function AdminPage() {
  const invitations = useAsyncData(() => api.admin.invitations());
  const groups = useAsyncData(() => api.admin.groups());
  const disciplines = useAsyncData(() => api.admin.disciplines());
  const teachers = useAsyncData(() => api.admin.teachers());
  const assignments = useAsyncData(() => api.admin.groupDisciplines());
  const events = useAsyncData(() => api.events.list());

  const [activeTab, setActiveTab] = useState("users");

  // Invite form
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<"student" | "teacher">("student");
  const [groupId, setGroupId] = useState("");

  // Direct user creation form
  const [directUsername, setDirectUsername] = useState("");
  const [directFullName, setDirectFullName] = useState("");
  const [directPassword, setDirectPassword] = useState("");
  const [directRole, setDirectRole] = useState<"student" | "teacher">("student");
  const [directGroupId, setDirectGroupId] = useState("");

  // Group / Discipline / Assignment forms
  const [newGroup, setNewGroup] = useState("");
  const [disciplineName, setDisciplineName] = useState("");
  const [disciplineDescription, setDisciplineDescription] = useState("");
  const [assignmentGroup, setAssignmentGroup] = useState("");
  const [assignmentDiscipline, setAssignmentDiscipline] = useState("");
  const [assignmentTeacher, setAssignmentTeacher] = useState("");

  // Event form
  const [eventTitle, setEventTitle] = useState("");
  const [eventDesc, setEventDesc] = useState("");
  const [eventType, setEventType] = useState<AcademicEvent["event_type"]>("general");
  const [eventStartsAt, setEventStartsAt] = useState("");
  const [eventLocation, setEventLocation] = useState("");
  const [eventDiscipline, setEventDiscipline] = useState("");
  const [eventGroup, setEventGroup] = useState("");

  const [createdInvitation, setCreatedInvitation] = useState<InvitationCreated | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loading =
    invitations.loading ||
    groups.loading ||
    disciplines.loading ||
    teachers.loading ||
    assignments.loading ||
    events.loading;
  const error =
    invitations.error ||
    groups.error ||
    disciplines.error ||
    teachers.error ||
    assignments.error ||
    events.error;

  async function refreshAll() {
    await Promise.all([
      invitations.reload(),
      groups.reload(),
      disciplines.reload(),
      teachers.reload(),
      assignments.reload(),
      events.reload(),
    ]);
  }

  if (loading) return <LoadingState label="Загружаем данные администратора…" />;
  if (error) return <ErrorState message={error} onRetry={refreshAll} />;

  async function createInvite(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);
    setCreatedInvitation(null);
    try {
      const created = await api.admin.createInvitation({
        username: username.trim(),
        full_name: fullName.trim(),
        role,
        ...(role === "student" ? { group_id: Number(groupId) } : {}),
      });
      setCreatedInvitation(created);
      setUsername("");
      setFullName("");
      setGroupId("");
      setFeedback("Приглашение создано. Скопируйте токен сейчас — повторно сервер его не покажет.");
      await invitations.reload();
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : "Не удалось создать приглашение");
    } finally {
      setBusy(false);
    }
  }

  async function createDirectUser(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const created = await api.admin.createUser({
        username: directUsername.trim(),
        full_name: directFullName.trim(),
        password: directPassword,
        role: directRole,
        ...(directRole === "student" ? { group_id: Number(directGroupId) } : {}),
      });
      setDirectUsername("");
      setDirectFullName("");
      setDirectPassword("");
      setDirectGroupId("");
      setFeedback(`Пользователь ${created.full_name} (${created.username}) создан.`);
      await teachers.reload();
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : "Не удалось создать пользователя");
    } finally {
      setBusy(false);
    }
  }

  async function revokeInvite(id: number) {
    if (!window.confirm("Отменить это приглашение?")) return;
    setBusy(true);
    setFeedback(null);
    try {
      await api.admin.revokeInvitation(id);
      setFeedback("Приглашение отменено.");
      await invitations.reload();
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : "Не удалось отменить приглашение");
    } finally {
      setBusy(false);
    }
  }

  async function createGroup(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await api.admin.createGroup(newGroup.trim());
      setNewGroup("");
      setFeedback("Учебная группа создана.");
      await groups.reload();
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : "Не удалось создать группу");
    } finally {
      setBusy(false);
    }
  }

  async function createDiscipline(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await api.admin.createDiscipline({
        name: disciplineName.trim(),
        description: disciplineDescription.trim() || null,
      });
      setDisciplineName("");
      setDisciplineDescription("");
      setFeedback("Дисциплина создана.");
      await disciplines.reload();
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : "Не удалось создать дисциплину");
    } finally {
      setBusy(false);
    }
  }

  async function createAssignment(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await api.admin.createAssignment({
        group_id: Number(assignmentGroup),
        discipline_id: Number(assignmentDiscipline),
        teacher_id: assignmentTeacher ? Number(assignmentTeacher) : null,
      });
      setAssignmentGroup("");
      setAssignmentDiscipline("");
      setAssignmentTeacher("");
      setFeedback("Назначение дисциплины группе сохранено.");
      await assignments.reload();
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : "Не удалось создать назначение");
    } finally {
      setBusy(false);
    }
  }

  async function deleteAssignment(id: number) {
    if (!window.confirm("Удалить назначение дисциплины?")) return;
    setBusy(true);
    try {
      await api.admin.deleteAssignment(id);
      setFeedback("Назначение удалено.");
      await assignments.reload();
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : "Не удалось удалить назначение");
    } finally {
      setBusy(false);
    }
  }

  async function createAcademicEvent(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await api.events.create({
        title: eventTitle.trim(),
        description: eventDesc.trim() || null,
        event_type: eventType,
        starts_at: new Date(eventStartsAt).toISOString(),
        location: eventLocation.trim() || null,
        discipline_id: eventDiscipline ? Number(eventDiscipline) : null,
        group_id: eventGroup ? Number(eventGroup) : null,
      });
      setEventTitle("");
      setEventDesc("");
      setEventStartsAt("");
      setEventLocation("");
      setEventDiscipline("");
      setEventGroup("");
      setFeedback("Учебное мероприятие создано, уведомления отправлены.");
      await events.reload();
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : "Не удалось создать мероприятие");
    } finally {
      setBusy(false);
    }
  }

  async function deleteAcademicEvent(id: number) {
    if (!window.confirm("Удалить учебное мероприятие?")) return;
    setBusy(true);
    try {
      await api.events.delete(id);
      setFeedback("Мероприятие удалено.");
      await events.reload();
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : "Не удалось удалить мероприятие");
    } finally {
      setBusy(false);
    }
  }

  const groupMap = new Map((groups.data ?? []).map((g) => [g.id, g.name]));
  const discMap = new Map((disciplines.data ?? []).map((d) => [d.id, d.name]));
  const teacherMap = new Map((teachers.data ?? []).map((t) => [t.id, t.full_name]));

  return (
    <>
      <PageHeading title="Панель администратора" description="Управление пользователями, группами, дисциплинами, назначениями и мероприятиями" />
      <div className="admin-metrics">
        <div><Users size={20} className="metric-icon" /><strong>{groups.data?.length ?? 0}</strong><small>Учебных групп</small></div>
        <div><BookOpen size={20} className="metric-icon" /><strong>{disciplines.data?.length ?? 0}</strong><small>Дисциплин</small></div>
        <div><ShieldCheck size={20} className="metric-icon" /><strong>{teachers.data?.length ?? 0}</strong><small>Преподавателей</small></div>
        <div><CalendarDays size={20} className="metric-icon" /><strong>{events.data?.length ?? 0}</strong><small>Мероприятий</small></div>
      </div>

      {feedback && (
        <div className={`notice ${feedback.includes("Не удалось") ? "notice-error" : "notice-success"}`} style={{ marginBottom: 14 }}>
          {feedback}
        </div>
      )}

      <div className="tabs-bar admin-tabs">
        {[
          { id: "users", label: "Приглашения и пользователи" },
          { id: "groups", label: "Учебные группы" },
          { id: "disciplines", label: "Дисциплины" },
          { id: "assignments", label: "Назначения" },
          { id: "events", label: "Мероприятия" },
        ].map((tab) => (
          <button key={tab.id} className={`tab-button ${activeTab === tab.id ? "active" : ""}`} onClick={() => setActiveTab(tab.id)}>
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "users" && (
        <div className="content-grid two-column">
          <div className="form-stack">
            <Card title="Создать приглашение" icon={<Link2 size={17} />}>
              <form className="form-stack" onSubmit={createInvite}>
                <label className="form-field"><span>Логин</span><input className="text-input" required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="ivanov_aa" /></label>
                <label className="form-field"><span>ФИО</span><input className="text-input" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Иванов Алексей Андреевич" /></label>
                <label className="form-field">
                  <span>Роль</span>
                  <select value={role} onChange={(e) => setRole(e.target.value as "student" | "teacher")}>
                    <option value="student">Студент</option>
                    <option value="teacher">Преподаватель</option>
                  </select>
                </label>
                {role === "student" && (
                  <label className="form-field">
                    <span>Учебная группа</span>
                    <select required value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                      <option value="">Выберите группу</option>
                      {groups.data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                    </select>
                  </label>
                )}
                <button className="button button-primary" disabled={busy}><Plus size={15} /> Создать приглашение</button>
              </form>
              {createdInvitation && (
                <div className="notice notice-info" style={{ marginTop: 12 }}>
                  <div>
                    <strong>Токен приглашения ({createdInvitation.username}):</strong>
                    <code style={{ display: "block", wordBreak: "break-all", marginTop: 6 }}>{createdInvitation.invitation_token}</code>
                  </div>
                </div>
              )}
            </Card>

            <Card title="Создать пользователя напрямую" icon={<UserPlus size={17} />}>
              <form className="form-stack" onSubmit={createDirectUser}>
                <label className="form-field"><span>Логин</span><input className="text-input" required value={directUsername} onChange={(e) => setDirectUsername(e.target.value)} placeholder="petrov_iv" /></label>
                <label className="form-field"><span>ФИО</span><input className="text-input" required value={directFullName} onChange={(e) => setDirectFullName(e.target.value)} placeholder="Петров Иван Васильевич" /></label>
                <label className="form-field"><span>Пароль (от 8 символов)</span><input className="text-input" type="password" required minLength={8} value={directPassword} onChange={(e) => setDirectPassword(e.target.value)} placeholder="••••••••" /></label>
                <label className="form-field">
                  <span>Роль</span>
                  <select value={directRole} onChange={(e) => setDirectRole(e.target.value as "student" | "teacher")}>
                    <option value="student">Студент</option>
                    <option value="teacher">Преподаватель</option>
                  </select>
                </label>
                {directRole === "student" && (
                  <label className="form-field">
                    <span>Учебная группа</span>
                    <select required value={directGroupId} onChange={(e) => setDirectGroupId(e.target.value)}>
                      <option value="">Выберите группу</option>
                      {groups.data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                    </select>
                  </label>
                )}
                <button className="button button-secondary" disabled={busy}><UserPlus size={15} /> Создать учётную запись</button>
              </form>
            </Card>
          </div>

          <Card title="История приглашений" icon={<ClipboardList size={17} />} badge={`${invitations.data?.length ?? 0}`}>
            {invitations.data?.length ? (
              <div className="stack-list">
                {invitations.data.map((inv) => {
                  const status = inv.used_at ? "Использовано" : inv.revoked_at ? "Отменено" : new Date(inv.expires_at) <= new Date() ? "Истекло" : "Активно";
                  return (
                    <div className="list-row" key={inv.id}>
                      <div className="list-row-main">
                        <strong>{inv.full_name} ({inv.username})</strong>
                        <small>{getRoleLabel(inv.role_name)}{inv.group_id ? ` · ${groupMap.get(inv.group_id) ?? inv.group_id}` : ""} · до {formatDateTime(inv.expires_at)}</small>
                      </div>
                      <span className={`badge ${status === "Активно" ? "badge-primary" : status === "Использовано" ? "badge-success" : "badge-muted"}`}>{status}</span>
                      {status === "Активно" && (
                        <button className="button button-quiet button-small" onClick={() => revokeInvite(inv.id)}>Отменить</button>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState title="Приглашений пока нет" />
            )}
          </Card>
        </div>
      )}

      {activeTab === "groups" && (
        <div className="content-grid two-column">
          <Card title="Создать группу" icon={<Plus size={17} />}>
            <form className="form-stack" onSubmit={createGroup}>
              <label className="form-field"><span>Название группы</span><input className="text-input" required value={newGroup} onChange={(e) => setNewGroup(e.target.value)} placeholder="ИКБО-01-24" /></label>
              <button className="button button-primary" disabled={busy}><Plus size={15} /> Создать группу</button>
            </form>
          </Card>
          <Card title="Учебные группы" icon={<Users size={17} />} badge={`${groups.data?.length ?? 0}`}>
            {groups.data?.length ? (
              <div className="stack-list">
                {groups.data.map((g) => <div className="list-row" key={g.id}><strong>{g.name}</strong><span className="caption-muted">ID: {g.id}</span></div>)}
              </div>
            ) : <EmptyState title="Групп нет" />}
          </Card>
        </div>
      )}

      {activeTab === "disciplines" && (
        <div className="content-grid two-column">
          <Card title="Создать дисциплину" icon={<Plus size={17} />}>
            <form className="form-stack" onSubmit={createDiscipline}>
              <label className="form-field"><span>Название</span><input className="text-input" required value={disciplineName} onChange={(e) => setDisciplineName(e.target.value)} placeholder="Алгоритмы и структуры данных" /></label>
              <label className="form-field"><span>Описание</span><textarea rows={3} className="textarea-input" value={disciplineDescription} onChange={(e) => setDisciplineDescription(e.target.value)} placeholder="Краткое описание курса…" /></label>
              <button className="button button-primary" disabled={busy}><Plus size={15} /> Создать дисциплину</button>
            </form>
          </Card>
          <Card title="Дисциплины" icon={<BookOpen size={17} />} badge={`${disciplines.data?.length ?? 0}`}>
            {disciplines.data?.length ? (
              <div className="stack-list">
                {disciplines.data.map((d) => (
                  <div className="list-row" key={d.id}>
                    <div className="list-row-main"><strong>{d.name}</strong><small>{d.description || "Без описания"}</small></div>
                  </div>
                ))}
              </div>
            ) : <EmptyState title="Дисциплин нет" />}
          </Card>
        </div>
      )}

      {activeTab === "assignments" && (
        <div className="content-grid two-column">
          <Card title="Назначить дисциплину и преподавателя" icon={<Plus size={17} />}>
            <form className="form-stack" onSubmit={createAssignment}>
              <label className="form-field">
                <span>Группа</span>
                <select required value={assignmentGroup} onChange={(e) => setAssignmentGroup(e.target.value)}>
                  <option value="">Выберите группу</option>
                  {groups.data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </label>
              <label className="form-field">
                <span>Дисциплина</span>
                <select required value={assignmentDiscipline} onChange={(e) => setAssignmentDiscipline(e.target.value)}>
                  <option value="">Выберите дисциплину</option>
                  {disciplines.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </label>
              <label className="form-field">
                <span>Преподаватель</span>
                <select value={assignmentTeacher} onChange={(e) => setAssignmentTeacher(e.target.value)}>
                  <option value="">По умолчанию дисциплины</option>
                  {teachers.data?.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                </select>
              </label>
              <button className="button button-primary" disabled={busy}><Plus size={15} /> Сохранить назначение</button>
            </form>
          </Card>
          <Card title="Текущие назначения" icon={<ClipboardList size={17} />} badge={`${assignments.data?.length ?? 0}`}>
            {assignments.data?.length ? (
              <div className="stack-list">
                {assignments.data.map((a) => (
                  <div className="list-row" key={a.id}>
                    <div className="list-row-main">
                      <strong>{discMap.get(a.discipline_id) ?? `Дисциплина #${a.discipline_id}`}</strong>
                      <small>{groupMap.get(a.group_id) ?? `Группа #${a.group_id}`} · {a.teacher_id ? teacherMap.get(a.teacher_id) ?? `Преп. #${a.teacher_id}` : "Преподаватель по умолчанию"}</small>
                    </div>
                    <button className="icon-button" title="Удалить" onClick={() => deleteAssignment(a.id)}><Trash2 size={15} /></button>
                  </div>
                ))}
              </div>
            ) : <EmptyState title="Назначений нет" />}
          </Card>
        </div>
      )}

      {activeTab === "events" && (
        <div className="content-grid two-column">
          <Card title="Создать учебное мероприятие" icon={<CalendarDays size={17} />}>
            <form className="form-stack" onSubmit={createAcademicEvent}>
              <label className="form-field"><span>Название</span><input className="text-input" required value={eventTitle} onChange={(e) => setEventTitle(e.target.value)} placeholder="Пересдача по базам данных" /></label>
              <label className="form-field">
                <span>Тип мероприятия</span>
                <select value={eventType} onChange={(e) => setEventType(e.target.value as AcademicEvent["event_type"])}>
                  <option value="general">Общее</option>
                  <option value="consultation">Консультация</option>
                  <option value="exam">Экзамен</option>
                  <option value="retake">Пересдача</option>
                  <option value="deadline">Рубеж</option>
                  <option value="olympiad">Олимпиада</option>
                </select>
              </label>
              <label className="form-field"><span>Дата и время</span><input className="text-input" type="datetime-local" required value={eventStartsAt} onChange={(e) => setEventStartsAt(e.target.value)} /></label>
              <label className="form-field"><span>Аудитория / ссылка</span><input className="text-input" value={eventLocation} onChange={(e) => setEventLocation(e.target.value)} placeholder="Аудитория А-312" /></label>
              <label className="form-field">
                <span>Дисциплина (необязательно)</span>
                <select value={eventDiscipline} onChange={(e) => setEventDiscipline(e.target.value)}>
                  <option value="">Без привязки</option>
                  {disciplines.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </label>
              <label className="form-field">
                <span>Группа (необязательно — если пусто, для всех)</span>
                <select value={eventGroup} onChange={(e) => setEventGroup(e.target.value)}>
                  <option value="">Для всех групп</option>
                  {groups.data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </label>
              <label className="form-field"><span>Описание</span><textarea rows={3} className="textarea-input" value={eventDesc} onChange={(e) => setEventDesc(e.target.value)} placeholder="Дополнительная информация…" /></label>
              <button className="button button-primary" disabled={busy}><Plus size={15} /> Создать мероприятие</button>
            </form>
          </Card>

          <Card title="Учебные мероприятия" icon={<CalendarDays size={17} />} badge={`${events.data?.length ?? 0}`}>
            {events.data?.length ? (
              <div className="stack-list">
                {events.data.map((ev) => (
                  <div className="list-row" key={ev.id}>
                    <div className="list-row-main">
                      <strong>{ev.title}</strong>
                      <small>
                        {formatDateTime(ev.starts_at)}
                        {ev.group_name ? ` · ${ev.group_name}` : " · Все группы"}
                        {ev.location ? ` · ${ev.location}` : ""}
                      </small>
                    </div>
                    <span className="badge badge-primary">{getEventTypeLabel(ev.event_type)}</span>
                    <button className="icon-button" title="Удалить" onClick={() => deleteAcademicEvent(ev.id)}><Trash2 size={15} /></button>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="Мероприятий пока нет" />
            )}
          </Card>
        </div>
      )}
    </>
  );
}
