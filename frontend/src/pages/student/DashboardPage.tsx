import { useEffect, useMemo, useRef, useState, type ReactNode, type DragEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpRight, CalendarCheck, ChevronRight, MessageCircle, ClipboardList, Bell, BookOpen, CalendarDays, Check, ClipboardCheck, Clock, Trash2, FileText, Menu, Plus, RefreshCw, SlidersHorizontal } from "lucide-react";
import { api } from "../../lib/api";
import { useResource } from "../../lib/hooks";
import { compactRoom, formatDate, formatTime, formatDayMonthTile, formatShortDate, getDeadlineCountdown, notificationTime, pluralRu, todayOnly, taskTitle } from "../../lib/format";
import type { DashboardSetting } from "../../lib/types";
import { useTopbarActions } from "../../components/layout/TopbarActionsContext";
import { DataRow, DisciplineCard, Empty, isCurrentLesson, ScheduleCard, Widget, WidgetLink } from "../../components/ui/DashboardUI";
import { Modal } from "../../components/ui/Modal";
import { ToastBanner } from "../../components/ui/FigmaUI";


import { settingsFor, TITLES } from "./dashboardSettings";

const widgetIcons: Record<string, typeof CalendarDays> = { schedule: CalendarDays, upcoming_tasks: Clock, events: CalendarCheck, disciplines: BookOpen, attendance: CalendarCheck, notifications: Bell };
const widgetDescriptions: Record<string, string> = { schedule: "Занятия на сегодня", upcoming_tasks: "Ближайшие учебные работы", disciplines: "Баллы и текущий семестр", events: "События университета", attendance: "Статистика по дисциплинам", notifications: "Обновления и сообщения" };
const isWidget = (b: DashboardSetting) => Object.prototype.hasOwnProperty.call(widgetIcons, b.block_key);
const widgetTitle = (b: DashboardSetting) => TITLES[b.block_key] ?? b.title;
const takeRows = <T,>(rows: T[], b: DashboardSetting, fallback = 0): T[] => {
  const count = Number(b.settings.item_limit ?? fallback);
  return count > 0 ? rows.slice(0, count) : rows;
};

export function StudentDashboardPage() {
  const res = useResource(async () => {
    const [dashboard, disciplines, tasks, schedule, events, notifications] = await Promise.all([api.student.dashboard(),api.student.disciplines(),api.student.tasks(),api.schedule(),api.events.list({upcoming_only:true}),api.notifications.list()]);
    return {dashboard,disciplines,tasks,schedule,events,notifications};
  }, []);
  const [params,setParams]=useSearchParams();
  const [mobile,setMobile]=useState(()=>window.matchMedia("(max-width:900px)").matches);
  useEffect(()=>{const q=window.matchMedia("(max-width:900px)");const onChange=()=>setMobile(q.matches);q.addEventListener("change",onChange);return()=>q.removeEventListener("change",onChange)},[]);
  const [draft,setDraft] = useState<DashboardSetting[] | null>(null);
  const [menu,setMenu] = useState<{kind:"add"|"slot"|"replace"|"settings"|"hide"|"move";key?:string}|null>(null);
  const [eventsOpen,setEventsOpen]=useState(false);
  const [eventSelection,setEventSelection]=useState<number|null>(null);
  const [period,setPeriod] = useState(7);
  const [itemLimit,setItemLimit] = useState(0);
  const [completedSetting,setCompletedSetting] = useState(false);
  const [saving,setSaving] = useState(false);
  const [toast,setToast] = useState<{title:string;subtitle?:string;tone?:"success"|"error"}|null>(null);
  const drag = useRef<string|null>(null);
  const [dragSource,setDragSource]=useState<string|null>(null);
  const [dragTarget,setDragTarget]=useState<string|null>(null);
  function finishDrag(){drag.current=null;setDragSource(null);setDragTarget(null);}
  const savingLock = useRef(false);
  const {setActions} = useTopbarActions();
  const edit = draft !== null;
  const settings = useMemo(() => settingsFor(res.data?.dashboard.blocks ?? []),[res.data]);
  useEffect(() => {
    if (params.get("edit") === "1" && settings.length) setDraft(current => current ?? settings.map(b => ({ ...b, settings: { ...b.settings } })));
    else { setDraft(null); setMenu(null); }
  }, [params, settings]);
  useEffect(() => {
    function close(e: KeyboardEvent) { if (e.key === "Escape" && menu) setMenu(null); }
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [menu]);
  function patch(key: string, change: Partial<DashboardSetting>) {
    setDraft(list => list?.map(b => b.block_key === key ? { ...b, ...change } : b) ?? null);
  }
  function move(key: string, targetKey: string) {
    setDraft(list => {
      if (!list || key === targetKey) return list;
      const next = [...list];
      if (mobile) {
        const first = next.findIndex(b => b.is_visible && isWidget(b));
        const second = next.findIndex((b, index) => index > first && b.is_visible && isWidget(b));
        if (next[first]?.block_key === "schedule" && next[second]?.block_key === "upcoming_tasks" && !next[first].settings.explicit_order) {
          [next[first], next[second]] = [next[second], next[first]];
        }
      }
      const from = next.findIndex(b => b.block_key === key), to = next.findIndex(b => b.block_key === targetKey);
      if (from < 0 || to < 0) return list;
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next.map(b => b.block_key === "schedule" ? { ...b, settings: { ...b.settings, explicit_order: true } } : b);
    });
  }
  async function save() {
    if (!draft || savingLock.current) return;
    savingLock.current = true;
    setSaving(true);
    try {
      await api.student.updateSettings(draft.map((b, i) => ({ ...b, position: i + 1 })));
      await res.reload();
      setParams({});
      setToast({ title: "Настройки сохранены", tone: "success" });
    } catch (e) {
      setToast({ title: "Не удалось сохранить настройки", subtitle: e instanceof Error ? e.message : undefined, tone: "error" });
    } finally { savingLock.current = false; setSaving(false); }
  }
  const available = (draft ?? settings).filter(b => isWidget(b) && !b.is_visible);
  function closeMenu() { setMenu(null); }
  function openMenu(kind: NonNullable<typeof menu>["kind"], key?: string) {
    setMenu(current => current?.kind === kind && current.key === key ? null : { kind, key });
  }
  function cancel() { setParams({}); }
  function startEdit() { setParams({ edit: "1" }); }
  function choose(key: string) {
    setDraft(list => {
      if (!list) return list;
      const from = list.findIndex(b => b.block_key === key && !b.is_visible);
      if (from < 0) return list;
      const to = menu?.key ? list.findIndex(b => b.block_key === menu.key) : -1;
      const next = [...list];
      next[from] = { ...next[from], is_visible: true };
      if (to >= 0 && to !== from) {
        next[to] = { ...next[to], is_visible: false };
        [next[to], next[from]] = [next[from], next[to]];
      }
      return next;
    });
    closeMenu();
  }
  function catalog(replacing = false) {
    if (mobile) return <>
      <h2>{replacing ? "Заменить виджет" : "Добавить на главную"}</h2>
      {available.map(b => <button type="button" className="sheet-option" key={b.block_key} aria-label={"Добавить: " + widgetTitle(b)} onClick={() => choose(b.block_key)}>{widgetTitle(b)}</button>)}
      {!available.length && <small>Все виджеты уже на главной</small>}
    </>;
    return <>
      <strong>{replacing ? "Заменить виджет" : "Добавить виджет"}</strong>
      <p className="widget-catalog-description">{replacing ? "Выберите блок для этого места." : "Доступные блоки, которые не отображаются на главной."}</p>
      {available.map(b => {
        const Icon = widgetIcons[b.block_key];
        return <button type="button" className="widget-choice" key={b.block_key} aria-label={`Добавить: ${widgetTitle(b)}`} onClick={() => choose(b.block_key)}>
          <span className="kit-icon"><Icon size={20}/></span>
          <span className="kit-copy"><strong>{widgetTitle(b)}</strong><small>{widgetDescriptions[b.block_key]}</small></span>
          <span className="widget-choice-plus" aria-hidden="true"><Plus size={16}/></span>
        </button>;
      })}
      {!available.length && <small>Все виджеты уже на главной</small>}
    </>;
  }
  function actionBar() {
    return <><button className="button button-quiet" disabled={saving} onClick={cancel}>Отмена</button>
      <span className="kit-menu-anchor"><button className="button button-secondary" disabled={saving || !available.length} aria-expanded={menu?.kind === "add"} onClick={() => openMenu("add")}><Plus size={16}/>Добавить виджет</button>
        {menu?.kind === "add" && <div className="kit-popover widget-catalog">{catalog()}</div>}
      </span>
      <button className="button button-primary" disabled={saving} onClick={save}><Check size={16}/>{saving ? "Сохраняем…" : "Сохранить"}</button>
    </>;
  }
  useEffect(() => {
    setActions(edit ? <div className="kit-topbar-editor desktop-only">{actionBar()}</div> : <button className="button button-quiet desktop-only dashboard-edit-trigger" disabled={!res.data} onClick={startEdit}><SlidersHorizontal size={16}/> Настроить</button>);
    return () => setActions(null);
  }, [setActions, settings, res.data, draft, saving, menu]);
  if (res.loading&&!res.data) return <div className="state-box">Загружаем главную…</div>;
  if(res.error||!res.data)return <div className="state-box state-error">{res.error??"Нет данных"}<button className="button button-secondary" onClick={res.reload}>Повторить</button></div>;
  const {dashboard,disciplines,tasks,schedule,events,notifications}=res.data;
  const today=schedule.filter(l=>new Date(l.starts_at).toDateString()===new Date().toDateString());const upcoming=today;
  const visible = (draft ?? settings).filter(b => b.is_visible && isWidget(b));
  const shown = mobile && visible[0]?.block_key === "schedule" && !visible[0].settings.explicit_order && visible[1]?.block_key === "upcoming_tasks"
    ? [visible[1], visible[0], ...visible.slice(2)] : visible;
  function render(b:DashboardSetting, editAction?:ReactNode){
    const key=b.block_key;
    if(key==="schedule")return <Widget title="Расписание" icon={CalendarDays} action={editAction??<span className="status-badge status-neutral">{mobile?formatDate(upcoming[0]?.starts_at??new Date().toISOString()):formatShortDate(upcoming[0]?.starts_at??new Date().toISOString())}</span>} footer={<div className="kit-row-between widget-full-footer"><WidgetLink to="/student/schedule">Всё расписание</WidgetLink><Link className="button button-secondary button-small" to="/student/check-in">Сканер кода</Link></div>}>{upcoming.length?takeRows(upcoming,b,3).map(l=><ScheduleCard key={l.id} lesson={l} to={`/student/disciplines/${l.discipline_id}`} current={isCurrentLesson(l.starts_at,l.ends_at)}/>):<Empty>Сегодня занятий нет</Empty>}</Widget>;
    if(key==="upcoming_tasks"){
      const days=Number(b.settings.period_days??7), completed=Boolean(b.settings.show_completed);
      const pending=tasks.filter(t=>(completed||!t.submission_status||t.submission_status==="revision_requested") && (days===0||new Date(t.deadline).getTime()<=Date.now()+days*86400000)).sort((a,b)=>a.deadline.localeCompare(b.deadline));
      return <Widget title="Дедлайны" icon={Clock} action={editAction??<span className="status-badge status-neutral">{pending.filter(t=>new Date(t.deadline).toDateString()===new Date().toDateString()).length} сегодня</span>} footer={mobile?<Link className="button button-secondary button-wide" to="/student/work">Все работы</Link>:<WidgetLink to="/student/work">Все дедлайны</WidgetLink>}>

        {pending.length?takeRows(pending,b,mobile?3:4).map(t=>{const cd=getDeadlineCountdown(t.deadline);const practice=t.work_type==="practice", control=t.work_type==="test", extra=t.work_type==="extra";return <div className="deadline-row" key={t.id}><Link to={`/student/work/${t.id}`} className="deadline-main"><DataRow icon={mobile?FileText:practice?ClipboardList:control?ClipboardCheck:FileText} title={taskTitle(t.title)} subtitle={mobile?`${t.discipline_name} · ${todayOnly(t.deadline)?`до ${formatTime(t.deadline)}`:formatShortDate(t.deadline)}`:t.discipline_name} tone={mobile?"violet":practice?"green":control?"blue":extra?"orange":"violet"}/></Link>{!mobile?<span className={`status-badge status-${cd.tone}`}>{cd.label}</span>:<ChevronRight size={16}/>}</div>}):<Empty>Нет заданий на выбранный период</Empty>}</Widget>;
    }
    if(key==="events")return <Widget title="Мероприятия" icon={CalendarCheck} action={editAction} footer={<button className="kit-link plain-link" onClick={()=>{setEventSelection(null);setEventsOpen(true)}}>Все мероприятия <ArrowUpRight size={16}/></button>}>{events.length?takeRows(events,b).map(e=>{const tile=formatDayMonthTile(e.starts_at);return <button type="button" className={`kit-item kit-data-row student-event-row${e.ends_at&&isCurrentLesson(e.starts_at,e.ends_at)?" kit-selected":""}`} key={e.id} onClick={()=>{setEventSelection(e.id);setEventsOpen(true)}}><span className="event-date-tile" aria-label={formatShortDate(e.starts_at)}><strong>{tile.day}</strong><span>{tile.month}</span></span><div className="kit-copy"><strong>{e.title}</strong><small>{formatTime(e.starts_at)}{e.ends_at?`–${formatTime(e.ends_at)}`:""}{compactRoom(e.location)?` · ${compactRoom(e.location)}`:""}</small></div>{e.ends_at&&isCurrentLesson(e.starts_at,e.ends_at)&&<span className="status-badge status-info">Сейчас</span>}<ArrowUpRight size={16}/></button>}):<Empty>Мероприятий пока нет</Empty>}</Widget>;
    if(key==="disciplines")return <Widget title={mobile?"Мои дисциплины":"Дисциплины"} icon={BookOpen} action={editAction??<WidgetLink to="/student/disciplines">Все дисциплины</WidgetLink>}><div className="kit-disciplines">{takeRows(disciplines,b).map(d=><DisciplineCard key={d.id} data={d}/>)}</div>{!disciplines.length&&<Empty>Нет дисциплин</Empty>}</Widget>;
    if(key==="notifications")return <Widget title="Уведомления" icon={Bell} action={editAction??<span className="status-badge status-info">{notifications.unread_count} {pluralRu(notifications.unread_count,"новое","новых","новых")}</span>} footer={<button className="kit-link plain-link" onClick={()=>window.dispatchEvent(new Event("kontur:notifications"))}>Все уведомления <ArrowUpRight size={16}/></button>}>{notifications.items.length?takeRows(notifications.items,b).map(n=><button type="button" className="kit-row-button" key={n.id} onClick={async()=>{if(!n.is_read)try{await api.notifications.markRead(n.id);await res.reload();}catch(e){setToast({title:"Ошибка",subtitle:String(e),tone:"error"});}}}><DataRow icon={n.kind==="comment"?MessageCircle:n.kind==="grade"?ClipboardCheck:n.kind==="schedule"?CalendarDays:FileText} tone={n.kind==="comment"?"green":n.kind==="schedule"?"neutral":n.kind==="grade"?"blue":"violet"} title={n.title} subtitle={n.message} selected={!n.is_read} aside={<><small>{notificationTime(n.created_at)}</small>{!n.is_read&&<span className="unread-pill"/>}</>}/></button>):<Empty>Нет уведомлений</Empty>}</Widget>;
    if(key==="attendance")return <Widget title="Посещаемость" icon={ClipboardCheck} action={editAction} footer={<WidgetLink to="/student/attendance">Подробнее</WidgetLink>}>{takeRows(disciplines,b).map(d=><Link className="kit-item kit-row-between" key={d.id} to={`/student/disciplines/${d.id}?tab=attendance`}><strong>{d.name}</strong><span>{d.attendance_percent}%</span></Link>)}</Widget>;
    const grades=dashboard.blocks.find(x=>x.block_key==="grades")?.data;
    return <Widget title="Оценки" icon={Check}>{Array.isArray(grades)&&grades.length?grades.map((g:{id:number;task_title:string;discipline_name:string;score:number})=><DataRow key={g.id} icon={Check} title={g.task_title} subtitle={g.discipline_name} aside={<strong>{g.score}</strong>}/>):<Empty>Оценок пока нет</Empty>}</Widget>;
  }
  function openSettings(b: DashboardSetting) {
    setPeriod(Number(b.settings.period_days ?? 7));
    setCompletedSetting(Boolean(b.settings.show_completed));
    setItemLimit(Number(b.settings.item_limit ?? (b.block_key === "schedule" ? 3 : 0)));
    openMenu("settings", b.block_key);
  }
  function controls(b: DashboardSetting) {
    const key = b.block_key;
    const label = widgetTitle(b);
    return <div className="kit-widget-controls" role="group" aria-label={`Редактирование: ${label}`}>
      <button type="button" draggable={!mobile && !saving} disabled={saving} className="icon-button" aria-label="Переместить виджет" title="Переместить" onClick={() => openMenu("move", key)}
        onDragStart={e => { drag.current = key; setDragSource(key); setMenu(null); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", key); }}
        onDragEnd={finishDrag}><Menu size={16}/></button>
      <button type="button" className="icon-button" disabled={saving} aria-label="Настройки виджета" title="Настройки виджета" onClick={() => openSettings(b)}><SlidersHorizontal size={16}/></button>
      <button type="button" className="icon-button" aria-label="Заменить виджет" title="Заменить" disabled={saving || !available.length} onClick={() => openMenu("replace", key)}><RefreshCw size={16}/></button>
      <button type="button" className="icon-button" aria-label="Скрыть виджет" title="Скрыть" disabled={saving} onClick={() => openMenu("hide", key)}><Trash2 size={16}/></button>
    </div>;
  }
  function menuContents(b?: DashboardSetting) {
    if (!menu || menu.kind === "add" || menu.kind === "slot" || menu.kind === "replace") return catalog(menu?.kind === "replace");
    if (!b) return null;
    if (menu.kind === "hide") return <>
      <strong>Скрыть виджет?</strong><small>Учебные данные сохранятся. Виджет можно вернуть.</small>
      <div className="widget-menu-actions"><button className="button button-quiet" onClick={closeMenu}>Отмена</button><button className="button button-primary" onClick={() => { patch(b.block_key, { is_visible: false }); closeMenu(); }}>Скрыть</button></div>
    </>;
    if (menu.kind === "move") {
      const index = shown.findIndex(item => item.block_key === b.block_key);
      return <><strong>Переместить виджет</strong>{([-1, 1] as const).map(delta => {
        const target = shown[index + delta];
        const Icon = delta < 0 ? ArrowUp : ArrowDown;
        return <button className="button button-secondary" key={delta} disabled={!target} onClick={() => { if (target) move(b.block_key, target.block_key); closeMenu(); }}><Icon size={16}/>{delta < 0 ? "Выше" : "Ниже"}</button>;
      })}</>;
    }
    const deadlines = b.block_key === "upcoming_tasks";
    return <><strong>Настройки виджета</strong><small>{widgetTitle(b)}</small>
      <fieldset className="widget-config-options">
        <legend>{deadlines ? "Период отображения" : "Количество строк"}</legend>
        {(deadlines ? [7, 14, 0] : [3, 5, 0]).map(n => <label key={n} className="widget-config-option">
          <input type="radio" name={`widget-setting-${b.block_key}`} checked={(deadlines ? period : itemLimit) === n} onChange={() => deadlines ? setPeriod(n) : setItemLimit(n)}/>
          {deadlines ? (n ? `Ближайшие ${n} дней` : "Все сроки") : (n ? String(n) : "Показывать все")}
        </label>)}
      </fieldset>
      {deadlines && <label><input type="checkbox" checked={completedSetting} onChange={e => setCompletedSetting(e.target.checked)}/> Показывать завершённые работы</label>}
      <div className="widget-menu-actions"><button className="button button-quiet" onClick={closeMenu}>Отмена</button>
        <button className="button button-primary" onClick={() => { patch(b.block_key, { settings: { ...b.settings, ...(deadlines ? { period_days: period, show_completed: completedSetting } : { item_limit: itemLimit }) } }); closeMenu(); }}>Применить</button>
      </div>
    </>;
  }
  function popover(b: DashboardSetting) {
    if (menu?.key !== b.block_key) return null;
    return <div className={`kit-popover kit-widget-popover${menu.kind === "slot" || menu.kind === "replace" ? " widget-catalog" : ""}`}>{menuContents(b)}</div>;
  }
  const eventsModal = eventsOpen && <Modal title={events.find(e=>e.id===eventSelection)?.title??"Мероприятия"} onClose={() => setEventsOpen(false)}><p className="muted">Раздел недоступен в демонстрационной версии.</p></Modal>;
  const mobileTarget = draft?.find(b => b.block_key === menu?.key);
  const postscript = <>{eventsModal}<ToastBanner toast={toast} onClose={() => setToast(null)}/></>;
  if (edit && mobile) return <>
    <div className="mobile-editor-heading"><button className="kit-link plain-link" onClick={cancel}><ArrowLeft size={18}/>Отменить изменения</button><h1>Настройка главной</h1><p className="muted">Выберите блоки и период дедлайнов</p></div>
    <div className="form-stack">
      {shown.map(b => <Widget key={b.block_key} className="kit-page-widget mobile-editor-card" title={b.block_key === "disciplines" ? "Мои дисциплины" : widgetTitle(b)} icon={widgetIcons[b.block_key]}>
        <p className="muted">{b.block_key === "upcoming_tasks" ? (Number(b.settings.period_days ?? 7) ? `На ${b.settings.period_days ?? 7} дней` : "Все сроки") : widgetDescriptions[b.block_key]}</p>
        {controls(b)}
      </Widget>)}
      {!shown.length && <div className="kit-hidden mobile-empty-dashboard"><span>Свободное место</span><button className="button button-secondary" onClick={() => openMenu("add")}><Plus size={16}/>Добавить виджет</button></div>}
    </div>
    <div className="mobile-action-bar">{available.length > 0 && <button className="button button-secondary" onClick={() => openMenu("add")} disabled={saving}>Выбрать другой блок</button>}<button className="button button-primary" onClick={save} disabled={saving}>Сохранить</button></div>
    {menu && <div className="sheet-overlay" onClick={closeMenu}><div className="mobile-sheet widget-editor-sheet" role="dialog" aria-modal="true" aria-label={mobileTarget ? widgetTitle(mobileTarget) : "Добавление виджета"} onClick={e => e.stopPropagation()}>
      <div className="sheet-handle"/>{menuContents(mobileTarget)}
      {menu.kind !== "settings" && menu.kind !== "hide" && <button className="sheet-option" onClick={closeMenu}>Отмена</button>}
    </div></div>}
    {postscript}
  </>;
  return <><div className={`kit-dashboard ${edit ? "kit-editing" : ""}`}>
    {(edit ? (draft ?? settings).filter(isWidget).filter((b, i) => b.is_visible || i < 5) : shown).map(b => {
      const dragClass = dragSource === b.block_key ? " widget-drag-source" : dragTarget === b.block_key ? " widget-drop-target" : "";
      const drop = {
        onDragOver: (e: DragEvent) => { if (edit && drag.current && drag.current!==b.block_key){e.preventDefault();e.dataTransfer.dropEffect="move";setDragTarget(b.block_key);} },
        onDragLeave: (e: DragEvent) => { if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setDragTarget(null); },
        onDrop: (e: DragEvent) => { if (!drag.current) return; e.preventDefault(); move(drag.current, b.block_key); finishDrag(); },
      };
      return !b.is_visible ? <div key={b.block_key} className={`kit-hidden kit-slot-${b.block_key}${dragClass}`} {...drop}>
        <strong>Свободное место</strong><button className="button button-secondary" aria-expanded={menu?.kind === "slot" && menu.key === b.block_key} onClick={() => openMenu("slot", b.block_key)}><Plus size={16}/>Добавить виджет</button>{popover(b)}
      </div> : <div key={b.block_key} className={`kit-slot kit-slot-${b.block_key}${dragClass}`} {...drop}>
        {render(b, edit ? controls(b) : undefined)}{edit && popover(b)}
      </div>;
    })}
    {!edit && !shown.length && <div className="kit-hidden"><strong>На главной нет виджетов</strong><button className="button button-secondary" onClick={startEdit}><Plus size={16}/>Добавить виджет</button></div>}
  </div>{postscript}</>;
}
