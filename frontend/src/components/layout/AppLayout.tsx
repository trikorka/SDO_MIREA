import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  AlertTriangle, Bell, BookOpen, CalendarDays, CalendarCheck, CheckCheck, ClipboardList, ChevronDown, ChevronRight, GraduationCap, MessageCircle, CircleHelp,
  ClipboardCheck, House, LayoutDashboard, LogOut, Menu,
  PanelLeftClose, PanelLeftOpen, Settings, SlidersHorizontal, User as UserIcon, X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import { api } from "../../lib/api";
import { formatDateTime, formatShortFio, getRoleLabel, taskTitle } from "../../lib/format";
import type { NotificationItem, SearchResults } from "../../lib/types";
import { SearchField } from "../ui/SearchField";
import { AvatarSquare } from "../ui/FigmaUI";
import { TopbarActionsProvider, useTopbarActions } from "./TopbarActionsContext";

interface NavEntry {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const studentLinks: NavEntry[] = [
  { to: "/student", label: "Главная", icon: House, end: true },
  { to: "/student/disciplines", label: "Мои курсы", icon: BookOpen },
  { to: "/student/attendance", label: "Посещаемость", icon: CalendarCheck },
  { to: "/student/retakes", label: "Пересдачи", icon: AlertTriangle },
];

const teacherLinks: NavEntry[] = [
  { to: "/teacher", label: "Главная", icon: House, end: true },
  { to: "/teacher/disciplines", label: "Мои дисциплины", icon: BookOpen },
  { to: "/teacher/attendance", label: "Посещаемость", icon: CalendarCheck },
  { to: "/teacher/schedule", label: "Расписание", icon: CalendarDays },
];

const adminLinks: NavEntry[] = [
  { to: "/admin", label: "Управление", icon: LayoutDashboard, end: true },
];

const studentMobileTabs: NavEntry[] = [
  { to: "/student", label: "Главная", icon: House, end: true },
  { to: "/student/work", label: "Работы", icon: BookOpen },
  { to: "/student/schedule", label: "Расписание", icon: CalendarDays },
  { to: "/student/attendance", label: "Посещения", icon: CalendarCheck },
  { to: "/profile", label: "Профиль", icon: UserIcon },
];

const teacherMobileTabs: NavEntry[] = [
  { to: "/teacher", label: "Главная", icon: House, end: true },
  { to: "/teacher/submissions", label: "Проверка", icon: BookOpen },
  { to: "/teacher/schedule", label: "Расписание", icon: CalendarDays },
  { to: "/teacher/attendance", label: "Журнал", icon: CalendarCheck },
  { to: "/profile", label: "Профиль", icon: UserIcon },
];

const adminMobileTabs: NavEntry[] = [
  { to: "/admin", label: "Управление", icon: LayoutDashboard, end: true },
  { to: "/profile", label: "Профиль", icon: UserIcon },
];

function AppShellInner() {
  const { user, logout } = useAuth();
  const { actions } = useTopbarActions();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [isMobile, setIsMobile] = useState(() => window.matchMedia("(max-width: 900px)").matches);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 900px)");
    const sync = () => setIsMobile(media.matches);
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  const studentHome = location.pathname === "/student";
  const mobileStudentHome = studentHome && isMobile;
  const editingHome = studentHome && new URLSearchParams(location.search).get("edit") === "1";
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen,setProfileOpen]=useState(false);
  const [contextLabel,setContextLabel]=useState("");

  // Global search state
  const [searchText, setSearchText] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string|null>(null);
  const searchRef = useRef<HTMLDivElement | null>(null);

  // Notifications popover state
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const notifRef = useRef<HTMLDivElement | null>(null);

  const role = user?.role_name ?? "student";
  const teacherJournal = role === "teacher" && location.pathname.startsWith("/teacher/disciplines/") && new URLSearchParams(location.search).get("tab") === "attendance";
  const studentGroupJournal = role === "student" && location.pathname.startsWith("/student/disciplines/") && new URLSearchParams(location.search).get("tab") === "attendance";
  const links = role === "teacher" ? teacherLinks : role === "admin" ? adminLinks : studentLinks;
  const mobileTabs = role === "teacher" ? teacherMobileTabs : role === "admin" ? adminMobileTabs : studentMobileTabs;
  const cabinetPrefix = role === "teacher" ? "ЛКП" : role === "admin" ? "ЛКА" : "ЛКС";
  const sectionCaption = role === "teacher" ? "ПРЕПОДАВАНИЕ" : role === "admin" ? "АДМИНИСТРИРОВАНИЕ" : "ОБУЧЕНИЕ";

  const currentPageLabel = (() => {
    if (location.pathname === "/profile") return "Профиль";
    const supportLabels: Record<string, string> = {academic:"Учебный отдел",feedback:"Обратная связь",help:"Помощь",settings:"Настройки","dashboard-teacher":"Настройка главной",qr:"QR-код"};
    if (location.pathname.startsWith("/support/")) return supportLabels[location.pathname.split("/").at(-1) ?? ""] ?? "Поддержка";
    if (location.pathname === "/student/submissions") return "Отправленные работы";
    if (location.pathname.startsWith("/student/disciplines/")) return contextLabel || "Дисциплина";
    if (location.pathname.startsWith("/student/work/")) return contextLabel || "Учебная работа";
    if (location.pathname.startsWith("/teacher/disciplines/")) return contextLabel || "Дисциплина";
    if (location.pathname.startsWith("/teacher/submissions/")) return contextLabel || "Проверка работы";
    if(location.pathname==="/student/work")return "Работы";
    if(location.pathname.endsWith("/schedule"))return "Расписание";
    if(location.pathname==="/teacher/submissions")return "На проверку";
    if(location.pathname==="/teacher/journal")return "Журнал оценок";
    return (
      links.find((item) =>
        item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
      )?.label ?? "Главная"
    );
  })();

  async function loadNotifications() {
    try {
      const res = await api.notifications.list();
      setNotifications(res.items);
      setUnreadCount(res.unread_count);
    } catch {
      // Ignore transient errors
    }
  }

  useEffect(() => {
    void loadNotifications();
    setMobileOpen(false);setProfileOpen(false);setContextLabel("");setSearchOpen(false);setSearchText("");setSearchResults(null);
    const m=location.pathname.match(/^\/(student|teacher)\/(disciplines|work|submissions)\/(\d+)$/);let live=true;if(m){const id=Number(m[3]);const request=m[2]==="disciplines"?(m[1]==="student"?api.student.discipline(id):api.teacher.discipline(id)).then(d=>d.discipline.name):m[2]==="work"?api.student.task(id).then(d=>d.discipline_name):api.teacher.submission(id).then(d=>d.task_title);void request.then(name=>{if(live)setContextLabel(name)}).catch(()=>{});}return ()=>{live=false};
  }, [location.pathname]);

  useEffect(()=>{const open=()=>{setNotifOpen(true);void loadNotifications();};window.addEventListener("kontur:notifications",open);return()=>window.removeEventListener("kontur:notifications",open);},[]);
  useEffect(() => {
    const trimmed = searchText.trim();
    if (!trimmed) {
      setSearchResults(null);
      setSearchOpen(false);
      setSearching(false);
      setSearchError(null);
      return;
    }
    let active = true;
    setSearchResults(null);
    setSearchError(null);
    setSearching(true);
    setSearchOpen(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.search(trimmed);
        if(active) setSearchResults(res);
      } catch (e) {
        if(active) {setSearchResults(null);setSearchError(e instanceof Error?e.message:"Ошибка поиска");}
      } finally {
        if(active)setSearching(false);
      }
    }, 240);
    return () => { active=false;window.clearTimeout(timer); };
  }, [searchText]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSearchOpen(false);
        setNotifOpen(false);
        setMobileOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  async function handleLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  async function markRead(id: number) {
    try {
      await api.notifications.markRead(id);
      await loadNotifications();
    } catch {
      // Ignore
    }
  }

  async function markAllRead() {
    try {
      await api.notifications.markAllRead();
      await loadNotifications();
    } catch {
      // Ignore
    }
  }

  function openSearchTarget(path: string) {
    setSearchOpen(false);
    setSearchText("");
    navigate(path);
  }

  const results = [
    { label: "Дисциплины", icon: BookOpen, items: (searchResults?.disciplines ?? []).map(d=>({
      key: d.id, title: d.name, subtitle: d.description,
      path: `/${role}/disciplines/${d.id}`,
    })) },
    { label: "Учебные работы", icon: ClipboardList, items: (searchResults?.tasks ?? []).map(t=>({
      key: t.id, title: taskTitle(t.title), subtitle: t.discipline_name,
      path: role === "teacher" ? `/teacher/disciplines/${t.discipline_id}?tab=tasks&task_id=${t.id}` : `/student/work/${t.id}`,
    })) },
    ...(role === "teacher" ? [{ label: "Ответы студентов", icon: ClipboardCheck, items: (searchResults?.submissions ?? []).map(a=>({
      key: a.id, title: formatShortFio(a.student_name), subtitle: a.task_title,
      path: `/teacher/submissions/${a.id}`,
    })) }] : []),
  ].filter(group=>group.items.length);
  const searchLabel = mobileStudentHome ? "Поиск по работам" : "Поиск по курсам";
  const searchBox = (
    <div className={`topbar-search-wrap${mobileStudentHome ? " in-page-search" : ""}`} ref={searchRef}>
      <SearchField value={searchText} onChange={setSearchText} placeholder={searchLabel} busy={searching}
        controls={searchOpen ? "global-search-results" : undefined}
        onFocus={()=>{if(searchText.trim())setSearchOpen(true);}}
        onKeyDown={e=>{
          if(e.key==="ArrowDown" && searchOpen) { e.preventDefault(); searchRef.current?.querySelector<HTMLAnchorElement>(".kit-search-result")?.focus(); }
          if(e.key==="Enter" && searchOpen && results[0]?.items[0]) { e.preventDefault(); openSearchTarget(results[0].items[0].path); }
        }}/>
      {searchOpen && searchText.trim() && <div className="kit-search-dropdown" id="global-search-results" role="region" aria-label="Результаты поиска"
        onKeyDown={e=>{
          if(e.key==="Escape") searchRef.current?.querySelector("input")?.focus();
          if(e.key!=="ArrowDown"&&e.key!=="ArrowUp")return;
          const links=Array.from(searchRef.current?.querySelectorAll<HTMLAnchorElement>(".kit-search-result")??[]);
          const index=links.indexOf(document.activeElement as HTMLAnchorElement);
          if(index<0)return;
          e.preventDefault();
          if(e.key==="ArrowUp"&&index===0)searchRef.current?.querySelector("input")?.focus();
          else links[Math.min(links.length-1,index+(e.key==="ArrowDown"?1:-1))]?.focus();
        }}>
        {searching && <p className="kit-search-state" role="status">Ищем…</p>}
        {searchError && <p className="kit-search-state" role="alert">{searchError}</p>}
        {!results.length && !searching && !searchError && <p className="kit-search-state" role="status">По запросу «{searchText.trim()}» ничего не найдено</p>}
        {results.map(({label,icon:Icon,items})=><section className="kit-search-section" key={label} aria-label={label}>
          <div className="kit-search-label">{label}</div>
          {items.map(item=><Link className={`kit-search-result${label==="Учебные работы"?" search-result-task":""}`}
            key={item.key} to={item.path} onClick={()=>{setSearchOpen(false);setSearchText("");}}>
            <span className="kit-search-tile"><Icon size={20} strokeWidth={1.5}/></span>
            <span className="kit-search-copy"><strong>{item.title}</strong>{item.subtitle && <small>{item.subtitle}</small>}</span>
            <ChevronRight className="kit-search-chevron" size={16} strokeWidth={1.5}/>
          </Link>)}
        </section>)}
        {!!results.length&&<div className="kit-search-hints desktop-only"><span>↑ ↓ Выбор</span><span>Enter Открыть</span><span>Esc Закрыть</span></div>}
      </div>}
    </div>
  );

  return (
    <div className={`app-shell${collapsed ? " sidebar-collapsed" : ""}${studentGroupJournal ? " group-journal-shell" : ""}${location.pathname==="/teacher/attendance"?" teacher-attendance-shell":""}${/^\/student\/work\/\d+$/.test(location.pathname)?" task-mobile-shell":""}${editingHome?" mobile-editor-shell":""}`}>
      {mobileOpen && (
        <button
          type="button"
          className="mobile-scrim"
          aria-label="Закрыть меню"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside className={`sidebar${mobileOpen ? " sidebar-mobile-open" : ""}`} aria-label="Навигация">
        <div className="brand-row">
          {!collapsed && (
            <>
              <img className="university-mark" src="/brand/mirea.svg" width={40} height={40} alt="" />
              <span className="brand-name">Контур МИРЭА</span>
            </>
          )}
          <button
            type="button"
            className="icon-button sidebar-toggle desktop-only"
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? "Развернуть меню" : "Свернуть меню"}
            aria-label={collapsed ? "Развернуть меню" : "Свернуть меню"}
          >
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
          <button
            type="button"
            className="icon-button sidebar-toggle mobile-only"
            onClick={() => setMobileOpen(false)}
            aria-label="Закрыть"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {!collapsed && <span className="nav-caption">{sectionCaption}</span>}
          {links.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `nav-link${(teacherJournal ? item.to === "/teacher/attendance" : isActive || (role === "student" && location.pathname.startsWith("/student/work/") && item.to === "/student/disciplines")) ? " active" : ""}`}
                title={collapsed ? item.label : undefined}
              >
                <Icon size={20} strokeWidth={1.5} />
                {!collapsed && <span>{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          {!collapsed && <span className="nav-caption">ПОДДЕРЖКА</span>}
          {role!=="admin"&&<><NavLink to="/support/academic" className="nav-link"><GraduationCap size={20}/>{!collapsed&&<span>Учебный отдел</span>}</NavLink><NavLink to="/support/feedback" className="nav-link"><MessageCircle size={20}/>{!collapsed&&<span>Обратная связь</span>}</NavLink><NavLink to="/support/help" className="nav-link"><CircleHelp size={20}/>{!collapsed&&<span>Помощь</span>}</NavLink><NavLink to="/support/settings" className="nav-link" aria-label="Настройки" title={collapsed ? "Настройки" : undefined}><Settings size={20} strokeWidth={1.5}/>{!collapsed&&<span>Настройки</span>}</NavLink></>}
          {user&&<div className="profile-menu-anchor"><button className="profile-row" type="button" onClick={()=>setProfileOpen(v=>!v)} aria-expanded={profileOpen}><AvatarSquare name={user.full_name} size="md" tone="blue"/>{!collapsed&&<><div className="profile-copy"><strong>{formatShortFio(user.full_name)}</strong><span>{role==="student"?user.group_name??"Студент":getRoleLabel(user.role_name)}</span></div><ChevronDown size={16}/></>}</button>{profileOpen&&<div className="profile-popover"><NavLink className="nav-link" to="/profile"><UserIcon size={20}/>Профиль</NavLink><button className="nav-link" onClick={handleLogout}><LogOut size={20}/>Выйти</button></div>}</div>}

        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-button mobile-menu-button"
              onClick={() => {setCollapsed(false);setMobileOpen(true);}}
              aria-label="Открыть разделы"
            >
              <Menu size={19} />
            </button>
            <span className="mobile-brand">
              <img className="university-mark" src="/brand/mirea.svg" width={24} height={24} alt="" />
              <span>Контур МИРЭА</span>
            </span>
            <nav className="breadcrumbs" aria-label="Навигационная цепочка">
              <span>{cabinetPrefix}</span>
              <span className="crumb-separator">›</span>
              {contextLabel&&<><NavLink to={role==="teacher"?"/teacher/disciplines":"/student"}>{role==="teacher"?"Мои дисциплины":"Главная"}</NavLink><span className="crumb-separator">›</span></>}<strong>{currentPageLabel}</strong>
            </nav>
          </div>

          <div className="topbar-actions">
            <div className="topbar-extra">{actions}</div>

            {!isMobile && role !== "admin" && searchBox}

            <div className={`topbar-notif-wrap${notifOpen?" notifications-open":""}`} ref={notifRef}>
              <button
                type="button"
                className="icon-button notification-button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  if (!notifOpen) void loadNotifications();
                }}
                aria-label="Уведомления"
              >
                <Bell size={17} />

              </button>

              {notifOpen && (
                <div className="topbar-popover" aria-label="Список уведомлений">
                  <div className="popover-head">
                    <strong>Уведомления {unreadCount > 0 ? `(${unreadCount})` : ""}</strong>
                    {unreadCount > 0 && (
                      <button type="button" className="button button-quiet button-small" onClick={markAllRead}>
                        <CheckCheck size={14} /> Прочитать все
                      </button>
                    )}
                  </div>
                  {notifications.length === 0 ? (
                    <div className="popover-empty">Новых уведомлений пока нет</div>
                  ) : (
                    <div className="popover-list">
                      {notifications.slice(0, 12).map((n) => (
                        <div
                          key={n.id}
                          className={`popover-notif${n.is_read ? "" : " unread"}`}
                          onClick={() => {
                            if (!n.is_read) void markRead(n.id);
                          }}
                        >
                          <div>
                            <strong>{n.title}</strong>
                            <p>{n.message}</p>
                            <small>{formatDateTime(n.created_at)}</small>
                          </div>
                          {!n.is_read && <span className="unread-pill" />}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <NavLink className="icon-button mobile-only journal-profile-control" to="/profile" aria-label="Профиль"><UserIcon size={18}/></NavLink>
            {role !== "admin" && (
              <button
                type="button"
                className="icon-button mobile-only journal-schedule-control"
                onClick={() => navigate(role === "teacher" ? "/teacher/schedule" : "/student/schedule")}
                aria-label="Расписание"
              >
                <CalendarDays size={18} />
              </button>
            )}
          </div>
        </header>

        <main className="page-content">
          {mobileStudentHome && !editingHome && <div className="student-mobile-intro">
            <div className="kit-mobile-heading"><h1>Главная</h1><button type="button" className="button button-quiet" onClick={() => navigate("/student?edit=1")}><SlidersHorizontal size={20}/> Настроить</button></div>
            {searchBox}
          </div>}
          {isMobile && !studentHome && role !== "admin" && location.pathname === "/teacher" && <div className="kit-mobile-global-search">{searchBox}</div>}
          <Outlet />
        </main>
      </div>

      <nav className="mobile-bottom-nav" aria-label="Нижняя навигация">
        {mobileTabs.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `mobile-tab${isActive || (studentGroupJournal && item.to === "/student/attendance") ? " active" : ""}`}
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}

export function AppLayout() {
  return (
    <TopbarActionsProvider>
      <AppShellInner />
    </TopbarActionsProvider>
  );
}
