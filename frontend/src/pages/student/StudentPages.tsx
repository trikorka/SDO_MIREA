import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle, ArrowLeft, ArrowRight, ArrowUpRight, Bell, BookOpen, CalendarDays,
  Check, CheckSquare, ChevronLeft, ChevronRight, ClipboardCheck, Clock, Download,
  ExternalLink, EyeOff, FileText, GripVertical, Paperclip, Plus, QrCode, Send,
  Settings, SlidersHorizontal, Sparkles, Trash2, Upload, Users,
} from "lucide-react";
import { api, ApiError, downloadProtectedFile } from "../../lib/api";
import { useResource } from "../../lib/hooks";
import {
  formatDate, formatDateTime, formatDayMonthTile, formatNumericDayMonth,
  formatShortDate, formatShortFio, formatTime, formatTimeRange,
  getAttendanceLabel, getDeadlineCountdown, getEventTypeLabel, getLessonTypeTag,
  getRetakeReasonLabel, getReviewLabel,
} from "../../lib/format";
import type {
  AcademicEvent, DashboardBlock, DashboardSetting,
  NotificationItem, ScheduleItem, StudentDiscipline, SubmissionAttempt,
  SubmissionComment, Task,
} from "../../lib/types";
import { useTopbarActions } from "../../components/layout/TopbarActionsContext";
import {
  AttendanceChip, AvatarSquare, BrsBar, BrsBreakdown, DonutRing,
  MarkdownPreview, ModalDialog, QrCodeCard, ToastBanner,
} from "../../components/ui/FigmaUI";

function reviewBadgeClass(status: string | null | undefined) {
  if (status === "reviewed") return "status-badge status-success";
  if (status === "revision_requested") return "status-badge status-danger";
  if (status === "in_review") return "status-badge status-info";
  if (status === "submitted") return "status-badge status-warning";
  return "status-badge status-neutral";
}

function groupByDay(items: ScheduleItem[]) {
  const map = new Map<string, ScheduleItem[]>();
  for (const item of items) {
    const key = formatDate(item.starts_at, { weekday: "long", day: "numeric", month: "long" });
    const list = map.get(key) ?? [];
    list.push(item);
    map.set(key, list);
  }
  return Array.from(map.entries());
}

export function StudentDashboardPage() {
  const { setActions } = useTopbarActions();
  const dashboard = useResource(() => api.student.dashboard(), []);
  const notificationsRes = useResource(() => api.notifications.list(), []);
  const [editMode, setEditMode] = useState(false);
  const [draftBlocks, setDraftBlocks] = useState<DashboardSetting[]>([]);
  const [saving, setSaving] = useState(false);
  const [confirmHideKey, setConfirmHideKey] = useState<string | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [deadlinesSettingsOpen, setDeadlinesSettingsOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [toast, setToast] = useState<{ title: string; subtitle?: string; tone?: "success" | "error" | "info" } | null>(null);

  const serverBlocks = dashboard.data?.blocks ?? [];

  const enterEditMode = useCallback(() => {
    const current = (dashboard.data?.blocks ?? [])
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((b, idx) => ({
        block_key: b.block_key,
        title: b.title,
        is_visible: b.is_visible,
        position: idx + 1,
        settings: { ...(b.settings ?? {}) },
      }));
    setDraftBlocks(current);
    setConfirmHideKey(null);
    setDeadlinesSettingsOpen(false);
    setEditMode(true);
  }, [dashboard.data]);

  const cancelEditMode = useCallback(() => {
    setEditMode(false);
    setConfirmHideKey(null);
    setDeadlinesSettingsOpen(false);
  }, []);

  const saveEditMode = useCallback(async () => {
    setSaving(true);
    try {
      const normalized = draftBlocks.map((b, idx) => ({ ...b, position: idx + 1 }));
      await api.student.updateSettings(normalized);
      await dashboard.reload();
      setEditMode(false);
      setConfirmHideKey(null);
      setDeadlinesSettingsOpen(false);
      setToast({ title: "Настройки сохранены", subtitle: "Главная страница обновлена", tone: "success" });
    } catch (err) {
      setToast({
        title: "Не удалось сохранить",
        subtitle: err instanceof ApiError ? err.message : "Попробуйте ещё раз",
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  }, [draftBlocks, dashboard]);

  useEffect(() => {
    if (editMode) {
      setActions(
        <div className="edit-toolbar-inline">
          <button type="button" className="button button-quiet button-small" onClick={cancelEditMode} disabled={saving}>
            Отмена
          </button>
          <button type="button" className="button button-secondary button-small" onClick={() => setAddModalOpen(true)} disabled={saving}>
            <Plus size={14} /> Добавить виджет
          </button>
          <button type="button" className="button button-primary button-small" onClick={saveEditMode} disabled={saving}>
            <Check size={14} /> {saving ? "Сохраняем…" : "Сохранить"}
          </button>
        </div>,
      );
    } else {
      setActions(
        <button type="button" className="button button-secondary button-small" onClick={enterEditMode}>
          <SlidersHorizontal size={14} /> Настроить
        </button>,
      );
    }
    return () => setActions(null);
  }, [editMode, saving, setActions, enterEditMode, cancelEditMode, saveEditMode]);

  const dataByKey = useMemo(() => {
    const map = new Map<string, DashboardBlock>();
    serverBlocks.forEach((b) => map.set(b.block_key, b));
    return map;
  }, [serverBlocks]);

  const orderedSettings: DashboardSetting[] = useMemo(() => {
    if (editMode) return draftBlocks;
    return serverBlocks
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((b) => ({
        block_key: b.block_key,
        title: b.title,
        is_visible: b.is_visible,
        position: b.position,
        settings: b.settings ?? {},
      }));
  }, [editMode, draftBlocks, serverBlocks]);

  const hiddenWidgets = orderedSettings.filter((b) => !b.is_visible);

  function toggleWidgetVisibility(key: string, visible: boolean) {
    setDraftBlocks((prev) => prev.map((b) => (b.block_key === key ? { ...b, is_visible: visible } : b)));
    setConfirmHideKey(null);
  }

  function updateWidgetSetting(key: string, patch: Record<string, unknown>) {
    setDraftBlocks((prev) =>
      prev.map((b) => (b.block_key === key ? { ...b, settings: { ...b.settings, ...patch } } : b)),
    );
  }

  function handleDrop(targetKey: string) {
    if (!dragKey || dragKey === targetKey) {
      setDragKey(null);
      setDragOverKey(null);
      return;
    }
    setDraftBlocks((prev) => {
      const list = prev.slice();
      const fromIdx = list.findIndex((b) => b.block_key === dragKey);
      const toIdx = list.findIndex((b) => b.block_key === targetKey);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      return list.map((item, idx) => ({ ...item, position: idx + 1 }));
    });
    setDragKey(null);
    setDragOverKey(null);
  }

  async function markNotificationRead(id: number) {
    try {
      await api.notifications.markRead(id);
      await notificationsRes.reload();
    } catch {
      // ignore
    }
  }

  if (dashboard.loading) return <div className="state-box">Загружаем главную страницу…</div>;
  if (dashboard.error) return <div className="state-box state-error">{dashboard.error}</div>;

  const visibleOrEditable = editMode ? orderedSettings : orderedSettings.filter((b) => b.is_visible);

  function renderWidgetContent(setting: DashboardSetting) {
    const raw = dataByKey.get(setting.block_key)?.data;

    if (setting.block_key === "schedule") {
      const items = Array.isArray(raw) ? (raw as ScheduleItem[]) : [];
      return (
        <>
          <div className="card-header">
            <div className="card-heading">
              <span className="card-icon"><CalendarDays size={16} /></span>
              <h2>Расписание</h2>
            </div>
            <div className="card-action">
              {!editMode && (
                <>
                  <button
                    type="button"
                    className="button button-quiet button-small"
                    onClick={() => setQrModalOpen(true)}
                    title="Сканер кода посещаемости"
                  >
                    <QrCode size={14} /> Код
                  </button>
                  <Link to="/student/schedule" className="text-link">
                    Всё <ArrowUpRight size={13} />
                  </Link>
                </>
              )}
            </div>
          </div>
          {items.length === 0 ? (
            <div className="empty-state">
              <strong>Ближайших пар нет</strong>
              <span>Откройте полное расписание, чтобы посмотреть занятия на неделю.</span>
            </div>
          ) : (
            <div className="stack-list">
              {items.slice(0, 4).map((lesson, idx) => (
                <Link
                  key={lesson.id}
                  to={`/student/disciplines/${lesson.discipline_id}`}
                  className={`schedule-row${idx === 0 ? " schedule-row-current" : ""}`}
                >
                  <div className="schedule-time">
                    <strong>{formatTime(lesson.starts_at)}</strong>
                    <span>{formatShortDate(lesson.starts_at)}</span>
                  </div>
                  <div className="schedule-row-content">
                    <strong>{lesson.discipline_name}</strong>
                    <small>{lesson.topic}</small>
                  </div>
                  <span className="status-badge status-info">{getLessonTypeTag(lesson.topic)}</span>
                </Link>
              ))}
            </div>
          )}
        </>
      );
    }

    if (setting.block_key === "deadlines") {
      const allTasks = Array.isArray(raw) ? (raw as Task[]) : [];
      const windowDays = Number(setting.settings.window_days ?? 14);
      const showCompleted = Boolean(setting.settings.show_completed ?? false);
      const now = Date.now();
      const filtered = allTasks.filter((t) => {
        if (!showCompleted && t.submission_status === "reviewed") return false;
        if (windowDays > 0) {
          const diffDays = (new Date(t.deadline).getTime() - now) / 86_400_000;
          if (diffDays > windowDays) return false;
        }
        return true;
      });
      const windowLabel = windowDays === 7 ? "7 дней" : windowDays === 14 ? "14 дней" : "Все сроки";

      return (
        <>
          <div className="card-header">
            <div className="card-heading">
              <span className="card-icon icon-orange"><Clock size={16} /></span>
              <h2>Дедлайны</h2>
              <span className="card-badge">{windowLabel}</span>
            </div>
            <div className="card-action">
              {!editMode && (
                <Link to="/student/work" className="text-link">
                  Все <ArrowUpRight size={13} />
                </Link>
              )}
            </div>
          </div>

          {editMode && deadlinesSettingsOpen && (
            <div className="notice notice-info" style={{ flexDirection: "column", gap: 8 }}>
              <strong>Настройка виджета «Дедлайны»</strong>
              <div className="inline-actions">
                {[
                  { days: 7, label: "7 дней" },
                  { days: 14, label: "14 дней" },
                  { days: 0, label: "Все сроки" },
                ].map((opt) => (
                  <button
                    key={opt.days}
                    type="button"
                    className={`button button-small ${windowDays === opt.days ? "button-primary" : "button-secondary"}`}
                    onClick={() => updateWidgetSetting("deadlines", { window_days: opt.days })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <label className="switch-label" style={{ marginLeft: 0 }}>
                <input
                  type="checkbox"
                  checked={showCompleted}
                  onChange={(e) => updateWidgetSetting("deadlines", { show_completed: e.target.checked })}
                />
                Показывать завершённые работы
              </label>
            </div>
          )}

          {filtered.length === 0 ? (
            <div className="empty-state">
              <strong>Срочных дедлайнов нет</strong>
              <span>Все ближайшие задания выполнены или находятся вне выбранного окна.</span>
            </div>
          ) : (
            <div className="stack-list">
              {filtered.slice(0, 4).map((task) => {
                const cd = getDeadlineCountdown(task.deadline);
                return (
                  <Link key={task.id} to={`/student/work/${task.id}`} className="list-row task-row">
                    <span className="list-icon icon-orange"><Paperclip size={15} /></span>
                    <div className="list-row-main">
                      <strong>{task.title}</strong>
                      <small>{task.discipline_name}</small>
                    </div>
                    <div className="list-row-meta">
                      <span className={`status-badge status-${cd.tone}`}>{cd.label}</span>
                      <span>до {task.max_score} б.</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </>
      );
    }

    if (setting.block_key === "events") {
      const items = Array.isArray(raw) ? (raw as AcademicEvent[]) : [];
      return (
        <>
          <div className="card-header">
            <div className="card-heading">
              <span className="card-icon icon-violet"><Sparkles size={16} /></span>
              <h2>Мероприятия</h2>
            </div>
            <div className="card-action">
              {!editMode && (
                <Link to="/student/retakes" className="text-link">
                  Все <ArrowUpRight size={13} />
                </Link>
              )}
            </div>
          </div>
          {items.length === 0 ? (
            <div className="empty-state">
              <strong>Мероприятий пока нет</strong>
              <span>Здесь появятся олимпиады, консультации и даты пересдач.</span>
            </div>
          ) : (
            <div className="stack-list">
              {items.slice(0, 3).map((ev) => {
                const tile = formatDayMonthTile(ev.starts_at);
                return (
                  <div key={ev.id} className="list-row">
                    <div className="event-date-tile">
                      <strong>{tile.day}</strong>
                      <span>{tile.month}</span>
                    </div>
                    <div className="list-row-main">
                      <strong>{ev.title}</strong>
                      <small>{ev.location || ev.discipline_name || getEventTypeLabel(ev.event_type)}</small>
                    </div>
                    <span className="status-badge status-violet">{getEventTypeLabel(ev.event_type)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </>
      );
    }

    if (setting.block_key === "disciplines") {
      const items = Array.isArray(raw) ? (raw as StudentDiscipline[]) : [];
      return (
        <>
          <div className="card-header">
            <div className="card-heading">
              <span className="card-icon"><BookOpen size={16} /></span>
              <h2>Дисциплины</h2>
              <span className="card-badge">{items.length}</span>
            </div>
            <div className="card-action">
              {!editMode && (
                <Link to="/student/disciplines" className="text-link">
                  Все курсы <ArrowUpRight size={13} />
                </Link>
              )}
            </div>
          </div>
          {items.length === 0 ? (
            <div className="empty-state">
              <strong>Дисциплины не назначены</strong>
            </div>
          ) : (
            <div className="discipline-grid">
              {items.slice(0, 4).map((disc) => {
                const toPass = Math.max(0, 40 - disc.score_total);
                return (
                  <Link key={disc.id} to={`/student/disciplines/${disc.id}`} className="discipline-card">
                    <div className="discipline-card-top">
                      <span className="status-badge status-info">БРС</span>
                      <span className="semester-tag">Семестр</span>
                    </div>
                    <strong>{disc.name}</strong>
                    <p>{disc.description || "Рабочая программа дисциплины"}</p>
                    <div className="discipline-progress">
                      <BrsBar
                        score={disc.score_total}
                        maxScore={disc.score_max || 100}
                        attendancePercent={disc.attendance_percent}
                        height={7}
                      />
                      <div className="discipline-foot">
                        <span><strong>{disc.score_total}</strong> / {disc.score_max || 100} б.</span>
                        <span>{toPass > 0 ? `До зачёта: ${toPass}` : `Посещ. ${disc.attendance_percent}%`}</span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </>
      );
    }

    if (setting.block_key === "notifications") {
      const list = notificationsRes.data?.items ?? (Array.isArray(raw) ? (raw as NotificationItem[]) : []);
      const unread = notificationsRes.data?.unread_count ?? list.filter((n) => !n.is_read).length;
      return (
        <>
          <div className="card-header">
            <div className="card-heading">
              <span className="card-icon"><Bell size={16} /></span>
              <h2>Уведомления</h2>
              {unread > 0 && <span className="status-badge status-info">{unread} новых</span>}
            </div>
          </div>
          {list.length === 0 ? (
            <div className="empty-state">
              <strong>Уведомлений нет</strong>
            </div>
          ) : (
            <div className="stack-list">
              {list.slice(0, 4).map((n) => (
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
        </>
      );
    }

    // Fallback for attendance or other widget keys
    const att = raw as { percent?: number; present?: number; total_lessons?: number } | null;
    const pct = att?.percent ?? 0;
    return (
      <>
        <div className="card-header">
          <div className="card-heading">
            <span className="card-icon icon-green"><ClipboardCheck size={16} /></span>
            <h2>{setting.title}</h2>
          </div>
          {!editMode && (
            <Link to="/student/attendance" className="text-link">
              Подробнее <ArrowUpRight size={13} />
            </Link>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <DonutRing percent={pct} sublabel="Посещено" tone="green" size={96} />
          <div className="list-row-main">
            <strong>{att?.present ?? 0} из {att?.total_lessons ?? 0} занятий</strong>
            <small>Сводка по посещаемости за семестр</small>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Главная</h1>
          <p className="muted">
            {editMode
              ? "Перетаскивайте виджеты, скрывайте лишние или настройте отображение дедлайнов"
              : "Расписание, ближайшие дедлайны, прогресс БРС и уведомления"}
          </p>
        </div>
      </div>

      <div className="dashboard-grid">
        {visibleOrEditable.map((setting) => {
          const isWide = setting.block_key === "disciplines";
          const spanClass = isWide ? "dashboard-card dashboard-span-2" : "dashboard-card";

          if (!setting.is_visible && editMode) {
            return (
              <div key={setting.block_key} className={spanClass}>
                <div className="widget-slot-empty">
                  <strong>Свободное место ({setting.title})</strong>
                  <span className="muted">Виджет скрыт с главной страницы</span>
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    onClick={() => toggleWidgetVisibility(setting.block_key, true)}
                  >
                    <Plus size={14} /> Вернуть виджет
                  </button>
                </div>
              </div>
            );
          }

          return (
            <div
              key={setting.block_key}
              className={`${spanClass}${editMode ? " draggable-widget" : ""}${dragOverKey === setting.block_key ? " drag-over" : ""}`}
              draggable={editMode}
              onDragStart={() => setDragKey(setting.block_key)}
              onDragOver={(e) => {
                if (!editMode) return;
                e.preventDefault();
                setDragOverKey(setting.block_key);
              }}
              onDragLeave={() => setDragOverKey(null)}
              onDrop={(e) => {
                if (!editMode) return;
                e.preventDefault();
                handleDrop(setting.block_key);
              }}
            >
              <section className="card" style={{ height: "100%" }}>
                {editMode && (
                  <div className="inline-actions" style={{ justifyContent: "space-between", marginBottom: 10 }}>
                    <span className="status-badge status-neutral">
                      <GripVertical size={12} /> Переместить
                    </span>
                    <div className="widget-edit-controls">
                      {setting.block_key === "deadlines" && (
                        <button
                          type="button"
                          className="widget-edit-btn"
                          title="Настроить виджет"
                          onClick={() => setDeadlinesSettingsOpen((v) => !v)}
                        >
                          <Settings size={14} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="widget-edit-btn danger"
                        title="Скрыть виджет"
                        onClick={() => setConfirmHideKey(setting.block_key)}
                      >
                        <EyeOff size={14} />
                      </button>
                    </div>
                  </div>
                )}

                {editMode && confirmHideKey === setting.block_key ? (
                  <div className="widget-confirm-overlay">
                    <strong>Скрыть виджет «{setting.title}»?</strong>
                    <span className="muted">Данные не удалятся — вы сможете вернуть виджет в любой момент.</span>
                    <div className="inline-actions">
                      <button
                        type="button"
                        className="button button-quiet button-small"
                        onClick={() => setConfirmHideKey(null)}
                      >
                        Отмена
                      </button>
                      <button
                        type="button"
                        className="button button-primary button-small"
                        onClick={() => toggleWidgetVisibility(setting.block_key, false)}
                      >
                        Скрыть
                      </button>
                    </div>
                  </div>
                ) : (
                  renderWidgetContent(setting)
                )}
              </section>
            </div>
          );
        })}
      </div>

      <ModalDialog
        open={addModalOpen}
        title="Добавить виджет"
        subtitle="Выберите скрытые виджеты, чтобы вернуть их на главную страницу"
        onClose={() => setAddModalOpen(false)}
      >
        {hiddenWidgets.length === 0 ? (
          <div className="empty-state">
            <strong>Все доступные виджеты уже отображаются</strong>
          </div>
        ) : (
          <div className="stack-list">
            {hiddenWidgets.map((w) => (
              <div key={w.block_key} className="list-row">
                <div className="list-row-main">
                  <strong>{w.title}</strong>
                  <small>Скрытый блок главной страницы</small>
                </div>
                <button
                  type="button"
                  className="button button-primary button-small"
                  onClick={() => {
                    toggleWidgetVisibility(w.block_key, true);
                    setAddModalOpen(false);
                  }}
                >
                  <Plus size={14} /> Добавить
                </button>
              </div>
            ))}
          </div>
        )}
      </ModalDialog>

      <ModalDialog
        open={qrModalOpen}
        title="Сканер кода посещаемости"
        subtitle="Отметка присутствия на текущем занятии"
        onClose={() => setQrModalOpen(false)}
      >
        <QrCodeCard
          code={`MIREA-${new Date().toISOString().slice(0, 10)}`}
          caption="Отсканируйте QR-код с экрана преподавателя в аудитории или передайте код старосте группы."
        />
      </ModalDialog>

      <ToastBanner toast={toast} onClose={() => setToast(null)} />
    </>
  );
}

export function StudentDisciplinesPage() {
  const res = useResource(() => api.student.disciplines(), []);
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("ru-RU");
    return (res.data ?? []).filter(
      (d) => !q || d.name.toLocaleLowerCase("ru-RU").includes(q) || (d.description ?? "").toLocaleLowerCase("ru-RU").includes(q),
    );
  }, [res.data, query]);

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Мои курсы</h1>
          <p className="muted">Учебные дисциплины, набранные баллы БРС и посещаемость</p>
        </div>
        <div className="page-heading-actions">
          <input
            type="search"
            className="text-input"
            style={{ width: 240 }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Фильтр по названию…"
          />
        </div>
      </div>

      {res.loading && <div className="state-box">Загружаем дисциплины…</div>}
      {res.error && <div className="state-box state-error">{res.error}</div>}
      {!res.loading && !res.error && (
        <div className="discipline-grid discipline-page-grid">
          {filtered.map((disc) => {
            const toPass = Math.max(0, 40 - disc.score_total);
            return (
              <Link key={disc.id} to={`/student/disciplines/${disc.id}`} className="discipline-card">
                <div className="discipline-card-top">
                  <span className="status-badge status-info">БРС</span>
                  <span className="semester-tag">Работ: {disc.tasks_count ?? 0}</span>
                </div>
                <strong>{disc.name}</strong>
                <p>{disc.description || "Описание дисциплины отсутствует"}</p>
                <div className="discipline-progress">
                  <BrsBar
                    score={disc.score_total}
                    maxScore={disc.score_max || 100}
                    attendancePercent={disc.attendance_percent}
                    height={7}
                  />
                  <div className="discipline-foot">
                    <span><strong>{disc.score_total}</strong> / {disc.score_max || 100} б.</span>
                    <span>{toPass > 0 ? `До зачёта: ${toPass}` : "Прогноз: зачтено"}</span>
                  </div>
                  <div className="discipline-foot">
                    <span>Посещаемость: {disc.attendance_percent}%</span>
                    <span>Материалов: {disc.materials_count ?? 0}</span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}

export function StudentDisciplinePage() {
  const { disciplineId } = useParams();
  const id = Number(disciplineId);
  const res = useResource(() => api.student.discipline(id), [id]);
  const [tab, setTab] = useState<"overview" | "tasks" | "participants" | "attendance">("overview");
  const [lessonPage, setLessonPage] = useState(0);

  if (res.loading) return <div className="state-box">Загружаем дисциплину…</div>;
  if (res.error || !res.data) return <div className="state-box state-error">{res.error || "Дисциплина не найдена"}</div>;

  const data = res.data;
  const maxScore = data.score_max || 100;
  const toPass = Math.max(0, 40 - data.score_total);
  const forecastTone = data.score_total >= 40 ? "success" : data.score_total >= 25 ? "warning" : "danger";
  const forecastText = data.score_total >= 40 ? "Прогноз: зачтено" : `До зачёта: ${toPass} б.`;

  const completedTasks = data.tasks.filter((t) => t.submission_status === "reviewed").length;
  const tkPercent = data.tasks.length ? Math.round((completedTasks / data.tasks.length) * 100) : 0;

  const matrix = data.attendance_matrix;
  const pageSize = 6;
  const totalLessonPages = matrix ? Math.max(1, Math.ceil(matrix.lessons.length / pageSize)) : 1;
  const pagedLessons = matrix ? matrix.lessons.slice(lessonPage * pageSize, (lessonPage + 1) * pageSize) : [];

  return (
    <>
      <div className="back-link-row">
        <Link to="/student/disciplines"><ArrowLeft size={14} /> К списку курсов</Link>
      </div>

      <div className="page-heading">
        <div>
          <div className="inline-actions" style={{ marginBottom: 8 }}>
            <span className="status-badge status-info">БРС</span>
            {data.group_name && <span className="status-badge status-neutral">{data.group_name}</span>}
          </div>
          <h1>{data.discipline.name}</h1>
          {data.discipline.description && <p className="muted">{data.discipline.description}</p>}
        </div>
      </div>

      <div className="tabs-row" role="tablist">
        {[
          { key: "overview", label: "Обзор" },
          { key: "tasks", label: `Учебные работы (${data.tasks.length})` },
          { key: "participants", label: `Участники (${(data.participants?.length ?? 0) + (data.teachers?.length ?? 0)})` },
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
                <div className="card-heading">
                  <span className="card-icon"><BookOpen size={16} /></span>
                  <h2>Балльно-рейтинговая система (БРС)</h2>
                </div>
                <span className={`status-badge status-${forecastTone}`}>{forecastText}</span>
              </div>
              <div className="score-overview">
                <strong>
                  {data.score_total} <span>/ {maxScore} баллов</span>
                </strong>
                <BrsBar
                  score={data.score_total}
                  maxScore={maxScore}
                  attendancePercent={data.attendance.percent}
                  showThreshold
                  threshold={40}
                  height={10}
                />
              </div>
              <BrsBreakdown score={data.score_total} maxScore={maxScore} attendancePercent={data.attendance.percent} />
            </section>

            <section className="card">
              <div className="card-header">
                <div className="card-heading">
                  <span className="card-icon"><CheckSquare size={16} /></span>
                  <h2>Ближайшие учебные работы</h2>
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
            </section>

            <section className="card">
              <div className="card-header">
                <div className="card-heading">
                  <span className="card-icon icon-violet"><FileText size={16} /></span>
                  <h2>Учебные материалы</h2>
                  <span className="card-badge">{data.materials.length}</span>
                </div>
              </div>
              {data.materials.length === 0 ? (
                <div className="empty-state"><strong>Материалы пока не загружены</strong></div>
              ) : (
                <div className="stack-list">
                  {data.materials.map((m) => (
                    <div key={m.id} className="list-row">
                      <span className="list-icon icon-violet"><FileText size={15} /></span>
                      <div className="list-row-main">
                        <strong>{m.title}</strong>
                        <small>{m.description || m.file_name || m.uploaded_by_name}</small>
                      </div>
                      <div className="inline-actions">
                        {m.file_url && (
                          <button
                            type="button"
                            className="button button-secondary button-small"
                            onClick={() => downloadProtectedFile(m.file_url!, m.file_name ?? undefined)}
                          >
                            <Download size={13} /> Скачать
                          </button>
                        )}
                        {m.external_url && (
                          <a href={m.external_url} target="_blank" rel="noreferrer" className="button button-quiet button-small">
                            <ExternalLink size={13} /> Открыть
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <div className="form-stack">
            <section className="card">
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
                  {data.attendance_history.slice(0, 12).map((item, idx) => (
                    <AttendanceChip
                      key={idx}
                      status={item.status}
                      title={`${formatShortDate(item.starts_at)} — ${item.lesson_topic} (${getAttendanceLabel(item.status)})`}
                    />
                  ))}
                </div>
              </div>
            </section>

            <section className="card">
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
            </section>
          </div>
        </div>
      )}

      {tab === "tasks" && (
        <div className="content-grid two-column">
          <section className="card">
            <div className="card-header">
              <div className="card-heading">
                <span className="card-icon"><CheckSquare size={16} /></span>
                <h2>Учебные работы</h2>
              </div>
            </div>
            {data.tasks.length === 0 ? (
              <div className="empty-state"><strong>Заданий по дисциплине нет</strong></div>
            ) : (
              <div className="stack-list">
                {data.tasks.map((t) => (
                  <Link key={t.id} to={`/student/work/${t.id}`} className="list-row">
                    <div className="list-row-main">
                      <strong>{t.title}</strong>
                      <small>Дедлайн: {formatDateTime(t.deadline)}</small>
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
              Проверено работ: <strong>{completedTasks}</strong> из <strong>{data.tasks.length}</strong>
            </p>
          </section>
        </div>
      )}

      {tab === "participants" && (
        <div className="content-grid two-column">
          <section className="card">
            <div className="card-header">
              <div className="card-heading">
                <span className="card-icon"><Users size={16} /></span>
                <h2>Студенты группы {data.group_name ?? ""}</h2>
              </div>
              <span className="card-badge">{data.participants?.length ?? 0}</span>
            </div>
            <div className="stack-list">
              {(data.participants ?? []).map((p) => (
                <div key={p.id} className="list-row">
                  <AvatarSquare name={p.full_name} size="sm" tone={p.is_current_user ? "blue" : "neutral"} />
                  <div className="list-row-main">
                    <strong>{p.full_name} {p.is_current_user ? "(вы)" : ""}</strong>
                    <small>@{p.username}</small>
                  </div>
                  {p.is_current_user && <span className="status-badge status-info">Вы</span>}
                </div>
              ))}
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div className="card-heading">
                <h2>Преподаватели</h2>
              </div>
            </div>
            <div className="stack-list">
              {(data.teachers ?? []).map((t) => (
                <div key={t.id} className="list-row">
                  <AvatarSquare name={t.full_name} size="sm" tone="blue" />
                  <div className="list-row-main">
                    <strong>{t.full_name}</strong>
                    <small>@{t.username}</small>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === "attendance" && (
        <div className="content-grid two-column">
          <section className="card">
            <div className="card-header">
              <div className="card-heading">
                <span className="card-icon icon-green"><ClipboardCheck size={16} /></span>
                <h2>Отметки за семестр</h2>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 14 }}>
              <DonutRing percent={data.attendance.percent} sublabel="Посещено" tone="green" size={100} />
              <div className="stats-list" style={{ flex: 1 }}>
                <div><span>Присутствовал (+)</span><strong>{data.attendance.present}</strong></div>
                <div><span>Уваж. причина (У)</span><strong>{data.attendance.excused ?? 0}</strong></div>
                <div><span>Отсутствовал (Н)</span><strong>{data.attendance.absent}</strong></div>
              </div>
            </div>
            <div className="att-chip-grid">
              {data.attendance_history.map((item, idx) => (
                <AttendanceChip
                  key={idx}
                  status={item.status}
                  title={`${formatShortDate(item.starts_at)} — ${item.lesson_topic}`}
                />
              ))}
            </div>
            <div className="att-legend">
              <span className="att-legend-item"><AttendanceChip status="present" size="sm" /> Был</span>
              <span className="att-legend-item"><AttendanceChip status="excused" size="sm" /> Уважительная</span>
              <span className="att-legend-item"><AttendanceChip status="absent" size="sm" /> Отсутствовал</span>
              <span className="att-legend-item"><AttendanceChip status={null} size="sm" /> Нет отметки</span>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div className="card-heading">
                <h2>История занятий {matrix?.group_name ? `(${matrix.group_name})` : ""}</h2>
              </div>
              {totalLessonPages > 1 && (
                <div className="inline-actions">
                  <button
                    type="button"
                    className="icon-button"
                    disabled={lessonPage === 0}
                    onClick={() => setLessonPage((p) => Math.max(0, p - 1))}
                    aria-label="Предыдущие даты"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="muted" style={{ fontSize: 11 }}>{lessonPage + 1} / {totalLessonPages}</span>
                  <button
                    type="button"
                    className="icon-button"
                    disabled={lessonPage >= totalLessonPages - 1}
                    onClick={() => setLessonPage((p) => Math.min(totalLessonPages - 1, p + 1))}
                    aria-label="Следующие даты"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
            </div>
            {!matrix || matrix.lessons.length === 0 ? (
              <div className="empty-state"><strong>Занятия по дисциплине ещё не запланированы</strong></div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Студент</th>
                      {pagedLessons.map((les) => (
                        <th key={les.id} title={les.topic} style={{ textAlign: "center" }}>
                          {formatNumericDayMonth(les.starts_at)}
                        </th>
                      ))}
                      <th style={{ textAlign: "right" }}>%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matrix.students.map((st) => (
                      <tr key={st.student_id} className={st.is_current_user ? "matrix-row-current" : undefined}>
                        <td>
                          <strong>{formatShortFio(st.full_name)}</strong>
                          {st.is_current_user && <span className="muted"> (вы)</span>}
                        </td>
                        {pagedLessons.map((les) => (
                          <td key={les.id} style={{ textAlign: "center" }}>
                            <AttendanceChip status={st.marks[String(les.id)] ?? null} size="sm" />
                          </td>
                        ))}
                        <td style={{ textAlign: "right", fontWeight: 650 }}>{st.percent}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}

export function StudentTasksPage() {
  const res = useResource(() => api.student.tasks(), []);
  const [filter, setFilter] = useState<"all" | "todo" | "review" | "revision" | "done">("all");

  const filtered = useMemo(() => {
    const items = res.data ?? [];
    if (filter === "todo") return items.filter((t) => !t.submission_status);
    if (filter === "review") return items.filter((t) => t.submission_status === "submitted" || t.submission_status === "in_review");
    if (filter === "revision") return items.filter((t) => t.submission_status === "revision_requested");
    if (filter === "done") return items.filter((t) => t.submission_status === "reviewed");
    return items;
  }, [res.data, filter]);

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Учебные работы</h1>
          <p className="muted">Все лабораторные, практические и контрольные задания</p>
        </div>
        <Link to="/student/submissions" className="button button-secondary">
          История отправок
        </Link>
      </div>

      <div className="filter-tabs">
        {[
          { key: "all", label: "Все" },
          { key: "todo", label: "Нужно сдать" },
          { key: "review", label: "На проверке" },
          { key: "revision", label: "На доработку" },
          { key: "done", label: "Проверенные" },
        ].map((f) => (
          <button key={f.key} type="button" className={filter === f.key ? "active" : ""} onClick={() => setFilter(f.key as typeof filter)}>
            {f.label}
          </button>
        ))}
      </div>

      {res.loading && <div className="state-box">Загружаем задания…</div>}
      {res.error && <div className="state-box state-error">{res.error}</div>}
      {!res.loading && !res.error && (
        <section className="card">
          {filtered.length === 0 ? (
            <div className="empty-state"><strong>Заданий по выбранному фильтру нет</strong></div>
          ) : (
            <div className="stack-list">
              {filtered.map((task) => {
                const cd = getDeadlineCountdown(task.deadline);
                return (
                  <Link key={task.id} to={`/student/work/${task.id}`} className="list-row">
                    <span className="list-icon icon-blue"><CheckSquare size={15} /></span>
                    <div className="list-row-main">
                      <strong>{task.title}</strong>
                      <small>{task.discipline_name} · дедлайн {formatDateTime(task.deadline)}</small>
                    </div>
                    <div className="list-row-meta">
                      <span className={reviewBadgeClass(task.submission_status)}>{getReviewLabel(task.submission_status)}</span>
                      <span className={`status-badge status-${cd.tone}`}>{cd.label} · до {task.max_score} б.</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      )}
    </>
  );
}

export function StudentTaskPage() {
  const { taskId } = useParams();
  const id = Number(taskId);
  const taskRes = useResource(() => api.student.task(id), [id]);
  const subsRes = useResource(() => api.student.submissions(), [id]);
  const allTasksRes = useResource(
    () => (taskRes.data ? api.student.tasks(taskRes.data.discipline_id) : Promise.resolve([])),
    [taskRes.data?.discipline_id],
  );

  const submission = useMemo(
    () => (subsRes.data ?? []).find((s) => s.task_id === id) ?? null,
    [subsRes.data, id],
  );

  const [attempts, setAttempts] = useState<SubmissionAttempt[]>([]);
  const [comments, setComments] = useState<SubmissionComment[]>([]);
  const [textAnswer, setTextAnswer] = useState("");
  const [editorTab, setEditorTab] = useState<"edit" | "preview">("edit");
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [commentText, setCommentText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ title: string; subtitle?: string; tone?: "success" | "error" } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadHistory = useCallback(async (subId: number) => {
    try {
      const [a, c] = await Promise.all([api.submissions.attempts(subId), api.submissions.comments(subId)]);
      setAttempts(a);
      setComments(c);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (submission) {
      setTextAnswer(submission.text_answer ?? "");
      void loadHistory(submission.id);
    } else {
      setAttempts([]);
      setComments([]);
    }
  }, [submission?.id, loadHistory]);

  const siblingTasks = allTasksRes.data ?? [];
  const currentIdx = siblingTasks.findIndex((t) => t.id === id);
  const prevTask = currentIdx > 0 ? siblingTasks[currentIdx - 1] : null;
  const nextTask = currentIdx >= 0 && currentIdx < siblingTasks.length - 1 ? siblingTasks[currentIdx + 1] : null;

  function pickFile(f: File | null) {
    setUploadError(null);
    if (!f) {
      setFile(null);
      return;
    }
    if (f.size > 10 * 1024 * 1024) {
      setUploadError("Файл превышает допустимый размер 10 МБ.");
      return;
    }
    setFile(f);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0] ?? null;
    pickFile(dropped);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setUploadError(null);
    if (!file && !textAnswer.trim()) {
      setUploadError("Добавьте текстовый ответ или прикрепите файл.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await api.student.submitTask(id, { file, textAnswer });
      setFile(null);
      await Promise.all([taskRes.reload(), subsRes.reload()]);
      await loadHistory(result.id);
      setToast({
        title: "Работа отправлена",
        subtitle: `Попытка №${result.attempt_number} передана на проверку`,
        tone: "success",
      });
    } catch (err) {
      setUploadError(err instanceof ApiError ? err.message : "Не удалось отправить работу.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddComment(e: FormEvent) {
    e.preventDefault();
    if (!submission || !commentText.trim()) return;
    try {
      await api.submissions.addComment(submission.id, commentText.trim());
      setCommentText("");
      await loadHistory(submission.id);
    } catch (err) {
      setToast({ title: "Ошибка", subtitle: err instanceof ApiError ? err.message : "Не удалось отправить комментарий", tone: "error" });
    }
  }

  if (taskRes.loading) return <div className="state-box">Загружаем задание…</div>;
  if (taskRes.error || !taskRes.data) return <div className="state-box state-error">{taskRes.error || "Задание не найдено"}</div>;

  const task = taskRes.data;
  const canSubmit = !submission || submission.review_status === "revision_requested";

  return (
    <>
      <div className="task-nav-bar">
        <div className="back-link-row" style={{ margin: 0 }}>
          <Link to={`/student/disciplines/${task.discipline_id}`}>
            <ArrowLeft size={14} /> К учебным работам
          </Link>
        </div>
        <div className="inline-actions">
          {prevTask && (
            <Link to={`/student/work/${prevTask.id}`} className="button button-quiet button-small">
              <ChevronLeft size={14} /> Предыдущая работа
            </Link>
          )}
          {nextTask && (
            <Link to={`/student/work/${nextTask.id}`} className="button button-quiet button-small">
              Следующая работа <ChevronRight size={14} />
            </Link>
          )}
        </div>
      </div>

      <div className="page-heading">
        <div>
          <h1>{task.title}</h1>
          <p className="muted">{task.discipline_name}</p>
        </div>
        <span className={reviewBadgeClass(task.submission_status)}>{getReviewLabel(task.submission_status)}</span>
      </div>

      <div className="content-grid task-detail-grid">
        <div className="form-stack">
          <section className="card task-description">
            <div className="card-header">
              <div className="card-heading"><h2>Задание</h2></div>
            </div>
            <p>{task.description || "Описание задания не указано."}</p>
            <div className="task-facts">
              <span><Clock size={14} /> Дедлайн: {formatDateTime(task.deadline)}</span>
              <span>Максимум: {task.max_score} баллов</span>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div className="card-heading"><h2>Мой ответ</h2></div>
              {submission && <span className="card-badge">Попытка #{submission.attempt_number ?? 1}</span>}
            </div>

            {submission?.review_status === "revision_requested" && (
              <div className="notice notice-warning">
                Преподаватель вернул работу на доработку. Исправьте ответ и отправьте повторную попытку.
              </div>
            )}

            {canSubmit ? (
              <form className="form-stack" onSubmit={handleSubmit}>
                <div>
                  <div className="md-tabs" role="tablist">
                    <button type="button" className={editorTab === "edit" ? "active" : ""} onClick={() => setEditorTab("edit")}>
                      Текст
                    </button>
                    <button type="button" className={editorTab === "preview" ? "active" : ""} onClick={() => setEditorTab("preview")}>
                      Предпросмотр
                    </button>
                  </div>
                  {editorTab === "edit" ? (
                    <textarea
                      className="textarea-input"
                      rows={5}
                      value={textAnswer}
                      onChange={(e) => setTextAnswer(e.target.value)}
                      placeholder="Напишите ответ или пояснение к решению (поддерживается Markdown)…"
                    />
                  ) : (
                    <MarkdownPreview text={textAnswer} />
                  )}
                </div>

                <div
                  className={`upload-zone${dragActive ? " drag-active" : ""}${uploadError ? " has-error" : ""}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={22} />
                  <strong>Перетащите файл сюда или выберите его</strong>
                  <span>PDF, DOCX, ZIP, PNG, JPG, TXT, PY — до 10 МБ</span>
                  <button type="button" className="button button-primary button-small" style={{ marginTop: 4 }}>
                    Выбрать файл
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
                  />
                </div>

                {uploadError && <div className="notice notice-error" style={{ marginBottom: 0 }}>{uploadError}</div>}

                {file && (
                  <div className="file-selected">
                    <FileText size={16} />
                    <div>
                      <strong>{file.name}</strong>
                      <small>{Math.max(1, Math.round(file.size / 1024))} КБ</small>
                    </div>
                    <button type="button" className="icon-button" onClick={() => setFile(null)} aria-label="Удалить файл">
                      <Trash2 size={15} />
                    </button>
                  </div>
                )}

                <div className="card-actions-end">
                  <button type="submit" className="button button-primary" disabled={submitting}>
                    <Send size={14} /> {submitting ? "Отправляем…" : submission ? "Отправить исправление" : "Отправить работу"}
                  </button>
                </div>
              </form>
            ) : (
              <div className="form-stack">
                {submission?.text_answer && (
                  <div className="text-answer-box">
                    <MarkdownPreview text={submission.text_answer} />
                  </div>
                )}
                {submission?.file_name && submission.file_url && (
                  <div className="file-selected">
                    <FileText size={16} />
                    <div>
                      <strong>{submission.file_name}</strong>
                      <small>Отправлено {formatDateTime(submission.submitted_at)}</small>
                    </div>
                    <button
                      type="button"
                      className="button button-secondary button-small"
                      onClick={() => downloadProtectedFile(submission.file_url!, submission.file_name ?? undefined)}
                    >
                      <Download size={14} /> Скачать
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          {attempts.length > 0 && (
            <section className="card">
              <div className="card-header">
                <div className="card-heading"><h2>История попыток</h2></div>
                <span className="card-badge">{attempts.length}</span>
              </div>
              <div className="stack-list">
                {attempts.map((a) => (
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

          {submission && (
            <section className="card">
              <div className="card-header">
                <div className="card-heading"><h2>Комментарии</h2></div>
              </div>
              {comments.length === 0 ? (
                <p className="muted" style={{ marginTop: 0 }}>Комментариев пока нет.</p>
              ) : (
                <div className="comments-list">
                  {comments.map((c) => (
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
              <form className="comment-form" onSubmit={handleAddComment}>
                <input
                  type="text"
                  className="text-input"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Написать комментарий преподавателю…"
                />
                <button type="submit" className="button button-primary button-small">
                  <Send size={13} />
                </button>
              </form>
            </section>
          )}
        </div>

        <div className="form-stack">
          <section className="card">
            <div className="card-header">
              <div className="card-heading"><h2>Сведения о работе</h2></div>
            </div>
            <div className="stats-list">
              <div><span>Дисциплина</span><strong>{task.discipline_name}</strong></div>
              <div><span>Срок сдачи</span><strong>{formatDateTime(task.deadline)}</strong></div>
              <div><span>Максимум баллов</span><strong>{task.max_score}</strong></div>
              <div><span>Статус</span><span className={reviewBadgeClass(task.submission_status)}>{getReviewLabel(task.submission_status)}</span></div>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div className="card-heading"><h2>Оценка и отзыв</h2></div>
            </div>
            {submission?.score != null ? (
              <div className="grade-detail-box">
                <div className="grade-big">
                  <strong>{submission.score}</strong> <span>/ {task.max_score} баллов</span>
                </div>
                {submission.grade_comment && <p className="muted" style={{ margin: 0 }}>{submission.grade_comment}</p>}
              </div>
            ) : (
              <p className="muted" style={{ margin: 0 }}>Оценка ещё не выставлена.</p>
            )}
          </section>
        </div>
      </div>

      <ToastBanner toast={toast} onClose={() => setToast(null)} />
    </>
  );
}

export function StudentSchedulePage() {
  const res = useResource(() => api.schedule(), []);
  const days = useMemo(() => groupByDay(res.data ?? []), [res.data]);

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Расписание</h1>
          <p className="muted">Занятия вашей учебной группы</p>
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
                  <Link key={les.id} to={`/student/disciplines/${les.discipline_id}`} className="schedule-row">
                    <div className="schedule-time">
                      <strong>{formatTime(les.starts_at)}</strong>
                      <small>{formatTimeRange(les.starts_at)}</small>
                    </div>
                    <div className="schedule-row-content">
                      <strong>{les.discipline_name}</strong>
                      <small>{les.topic}</small>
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

export function StudentSubmissionsPage() {
  const res = useResource(() => api.student.submissions(), []);
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Отправленные работы</h1>
          <p className="muted">История ваших отправок, статусов проверки и оценок</p>
        </div>
      </div>
      {res.loading && <div className="state-box">Загружаем работы…</div>}
      {res.error && <div className="state-box state-error">{res.error}</div>}
      {!res.loading && !res.error && (
        <section className="card">
          {(res.data ?? []).length === 0 ? (
            <div className="empty-state"><strong>Вы ещё не отправляли работы</strong></div>
          ) : (
            <div className="stack-list">
              {(res.data ?? []).map((s) => (
                <Link key={s.id} to={`/student/work/${s.task_id}`} className="list-row">
                  <span className="list-icon icon-blue"><FileText size={15} /></span>
                  <div className="list-row-main">
                    <strong>Работа #{s.task_id} {s.file_name ? `· ${s.file_name}` : ""}</strong>
                    <small>Попытка #{s.attempt_number ?? 1} · {formatDateTime(s.submitted_at)}</small>
                  </div>
                  <div className="list-row-meta">
                    {s.score != null && <strong>{s.score} / {s.max_score ?? 100}</strong>}
                    <span className={reviewBadgeClass(s.review_status)}>{getReviewLabel(s.review_status)}</span>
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

export function StudentAttendancePage() {
  const res = useResource(() => api.student.disciplines(), []);
  const items = res.data ?? [];
  const avgPct = items.length ? Math.round(items.reduce((acc, d) => acc + d.attendance_percent, 0) / items.length) : 0;

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Посещаемость</h1>
          <p className="muted">Сводка посещений по каждой дисциплине</p>
        </div>
      </div>
      {res.loading && <div className="state-box">Загружаем посещаемость…</div>}
      {res.error && <div className="state-box state-error">{res.error}</div>}
      {!res.loading && !res.error && (
        <div className="form-stack">
          <section className="card" style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <DonutRing percent={avgPct} sublabel="Средняя" tone={avgPct >= 75 ? "green" : avgPct >= 50 ? "warning" : "danger"} size={108} />
            <div>
              <h2 style={{ margin: "0 0 4px", fontSize: 16 }}>Общая посещаемость за семестр</h2>
              <p className="muted" style={{ margin: 0 }}>Нажмите на дисциплину, чтобы открыть подробную матрицу занятий группы.</p>
            </div>
          </section>
          <div className="stack-list">
            {items.map((d) => (
              <Link key={d.id} to={`/student/disciplines/${d.id}`} className="attendance-discipline-card">
                <DonutRing percent={d.attendance_percent} size={64} strokeWidth={7} tone={d.attendance_percent >= 75 ? "green" : "warning"} />
                <div>
                  <strong>{d.name}</strong>
                  <small>
                    Посещено: {d.attendance_present ?? 0} из {d.attendance_total ?? 0} занятий
                  </small>
                </div>
                <ArrowRight size={16} className="row-arrow" />
              </Link>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

export function StudentRetakesPage() {
  const res = useResource(() => api.student.retakes(), []);
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Пересдачи и задолженности</h1>
          <p className="muted">Работы на доработку, просроченные дедлайны и назначенные пересдачи</p>
        </div>
      </div>
      {res.loading && <div className="state-box">Загружаем список пересдач…</div>}
      {res.error && <div className="state-box state-error">{res.error}</div>}
      {!res.loading && !res.error && res.data && (
        <div className="content-grid two-column">
          <section className="card">
            <div className="card-header">
              <div className="card-heading">
                <span className="card-icon icon-orange"><AlertTriangle size={16} /></span>
                <h2>Требуют внимания</h2>
                <span className="card-badge">{res.data.items.length}</span>
              </div>
            </div>
            {res.data.items.length === 0 ? (
              <div className="empty-state"><strong>Задолженностей нет</strong><span>Все работы сданы в срок.</span></div>
            ) : (
              <div className="stack-list">
                {res.data.items.map((item) => (
                  <Link key={item.task_id} to={`/student/work/${item.task_id}`} className="list-row">
                    <div className="list-row-main">
                      <strong>{item.task_title}</strong>
                      <small>{item.discipline_name} · {item.comment || `Дедлайн: ${formatDateTime(item.deadline)}`}</small>
                    </div>
                    <span className="status-badge status-danger">{getRetakeReasonLabel(item.reason)}</span>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <div className="card-heading">
                <span className="card-icon icon-violet"><CalendarDays size={16} /></span>
                <h2>Назначенные пересдачи</h2>
              </div>
            </div>
            {res.data.events.length === 0 ? (
              <div className="empty-state"><strong>Официальных пересдач не назначено</strong></div>
            ) : (
              <div className="stack-list">
                {res.data.events.map((ev) => {
                  const tile = formatDayMonthTile(ev.starts_at);
                  return (
                    <div key={ev.id} className="list-row">
                      <div className="event-date-tile">
                        <strong>{tile.day}</strong>
                        <span>{tile.month}</span>
                      </div>
                      <div className="list-row-main">
                        <strong>{ev.title}</strong>
                        <small>{ev.location || ev.discipline_name || formatDateTime(ev.starts_at)}</small>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}

export function StudentSettingsPage() {
  const res = useResource(() => api.student.settings(), []);
  const [blocks, setBlocks] = useState<DashboardSetting[]>([]);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ title: string; subtitle?: string; tone?: "success" | "error" } | null>(null);

  useEffect(() => {
    if (res.data) setBlocks(res.data.slice().sort((a, b) => a.position - b.position));
  }, [res.data]);

  function move(idx: number, dir: -1 | 1) {
    const next = idx + dir;
    if (next < 0 || next >= blocks.length) return;
    const copy = blocks.slice();
    const [item] = copy.splice(idx, 1);
    copy.splice(next, 0, item);
    setBlocks(copy.map((b, i) => ({ ...b, position: i + 1 })));
  }

  async function save() {
    setSaving(true);
    try {
      await api.student.updateSettings(blocks);
      setToast({ title: "Настройки сохранены", subtitle: "Главная страница обновлена", tone: "success" });
    } catch (err) {
      setToast({ title: "Ошибка сохранения", subtitle: err instanceof ApiError ? err.message : "Попробуйте снова", tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Настройки главной страницы</h1>
          <p className="muted">Управляйте видимостью и порядком виджетов личного кабинета</p>
        </div>
        <button type="button" className="button button-primary" disabled={saving} onClick={save}>
          {saving ? "Сохраняем…" : "Сохранить настройки"}
        </button>
      </div>
      {res.loading && <div className="state-box">Загружаем настройки…</div>}
      {res.error && <div className="state-box state-error">{res.error}</div>}
      {!res.loading && !res.error && (
        <section className="card">
          <div className="settings-list">
            {blocks.map((b, idx) => (
              <div key={b.block_key} className="settings-row">
                <div className="settings-row-copy">
                  <strong>{b.title}</strong>
                  <small>Позиция {idx + 1}</small>
                </div>
                <div className="settings-row-actions">
                  <button type="button" className="button button-quiet button-small" disabled={idx === 0} onClick={() => move(idx, -1)}>
                    Выше
                  </button>
                  <button type="button" className="button button-quiet button-small" disabled={idx === blocks.length - 1} onClick={() => move(idx, 1)}>
                    Ниже
                  </button>
                  <label className="switch-label">
                    <input
                      type="checkbox"
                      checked={b.is_visible}
                      onChange={(e) =>
                        setBlocks((prev) =>
                          prev.map((item) => (item.block_key === b.block_key ? { ...item, is_visible: e.target.checked } : item)),
                        )
                      }
                    />
                    Показывать
                  </label>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      <ToastBanner toast={toast} onClose={() => setToast(null)} />
    </>
  );
}
