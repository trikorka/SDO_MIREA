import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  AlertTriangle, Bell, BookOpen, CalendarDays, CheckCheck, CheckSquare,
  ClipboardCheck, FileText, House, LayoutDashboard, LogOut, Menu,
  PanelLeftClose, PanelLeftOpen, Settings, User as UserIcon, Users, X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import { api } from "../../lib/api";
import { formatDateTime, formatShortFio, getRoleLabel } from "../../lib/format";
import type { NotificationItem, SearchResults } from "../../lib/types";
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
  { to: "/student/work", label: "Учебные работы", icon: CheckSquare },
  { to: "/student/schedule", label: "Расписание", icon: CalendarDays },
  { to: "/student/attendance", label: "Посещаемость", icon: ClipboardCheck },
  { to: "/student/retakes", label: "Пересдачи", icon: AlertTriangle },
];

const teacherLinks: NavEntry[] = [
  { to: "/teacher", label: "Главная", icon: House, end: true },
  { to: "/teacher/disciplines", label: "Мои дисциплины", icon: BookOpen },
  { to: "/teacher/submissions", label: "На проверку", icon: ClipboardCheck },
  { to: "/teacher/attendance", label: "Посещаемость", icon: CheckSquare },
  { to: "/teacher/schedule", label: "Расписание", icon: CalendarDays },
  { to: "/teacher/journal", label: "Журнал группы", icon: Users },
];

const adminLinks: NavEntry[] = [
  { to: "/admin", label: "Управление", icon: LayoutDashboard, end: true },
];

const studentMobileTabs: NavEntry[] = [
  { to: "/student", label: "Главная", icon: House, end: true },
  { to: "/student/work", label: "Работы", icon: CheckSquare },
  { to: "/student/schedule", label: "Расписание", icon: CalendarDays },
  { to: "/student/attendance", label: "Посещения", icon: ClipboardCheck },
  { to: "/profile", label: "Профиль", icon: UserIcon },
];

const teacherMobileTabs: NavEntry[] = [
  { to: "/teacher", label: "Главная", icon: House, end: true },
  { to: "/teacher/submissions", label: "Проверка", icon: ClipboardCheck },
  { to: "/teacher/schedule", label: "Расписание", icon: CalendarDays },
  { to: "/teacher/journal", label: "Журнал", icon: Users },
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
  const [mobileOpen, setMobileOpen] = useState(false);

  // Global search state
  const [searchText, setSearchText] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const searchRef = useRef<HTMLDivElement | null>(null);

  // Notifications popover state
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const notifRef = useRef<HTMLDivElement | null>(null);

  const role = user?.role_name ?? "student";
  const links = role === "teacher" ? teacherLinks : role === "admin" ? adminLinks : studentLinks;
  const mobileTabs = role === "teacher" ? teacherMobileTabs : role === "admin" ? adminMobileTabs : studentMobileTabs;
  const cabinetPrefix = role === "teacher" ? "ЛКП" : role === "admin" ? "ЛКА" : "ЛКС";
  const sectionCaption = role === "teacher" ? "ПРЕПОДАВАНИЕ" : role === "admin" ? "АДМИНИСТРИРОВАНИЕ" : "ОБУЧЕНИЕ";

  const currentPageLabel = (() => {
    if (location.pathname === "/profile") return "Профиль";
    if (location.pathname === "/student/settings") return "Настройки";
    if (location.pathname === "/student/submissions") return "Отправленные работы";
    if (location.pathname.startsWith("/student/disciplines/")) return "Дисциплина";
    if (location.pathname.startsWith("/student/work/")) return "Учебная работа";
    if (location.pathname.startsWith("/teacher/disciplines/")) return "Дисциплина";
    if (location.pathname.startsWith("/teacher/submissions/")) return "Проверка работы";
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
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const trimmed = searchText.trim();
    if (trimmed.length < 2) {
      setSearchResults(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.search(trimmed);
        setSearchResults(res);
        setSearchOpen(true);
      } catch {
        setSearchResults(null);
      } finally {
        setSearching(false);
      }
    }, 240);
    return () => window.clearTimeout(timer);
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

  const hasSearchHits = Boolean(
    searchResults &&
      (searchResults.disciplines.length ||
        searchResults.tasks.length ||
        searchResults.materials.length ||
        searchResults.events.length ||
        searchResults.submissions.length),
  );

  return (
    <div className={`app-shell${collapsed ? " sidebar-collapsed" : ""}`}>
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
          <span className="brand-mark" aria-hidden="true">М</span>
          {!collapsed && <span className="brand-name">СДО МИРЭА</span>}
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
                className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
                title={collapsed ? item.label : undefined}
              >
                <Icon size={17} />
                {!collapsed && <span>{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          {!collapsed && <span className="nav-caption">ПОДДЕРЖКА</span>}
          {role === "student" && (
            <NavLink
              to="/student/settings"
              className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
              title={collapsed ? "Настройки" : undefined}
            >
              <Settings size={17} />
              {!collapsed && <span>Настройки</span>}
            </NavLink>
          )}
          <NavLink
            to="/profile"
            className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
            title={collapsed ? "Профиль" : undefined}
          >
            <UserIcon size={17} />
            {!collapsed && <span>Профиль</span>}
          </NavLink>
          <button
            type="button"
            className="nav-link"
            onClick={handleLogout}
            title={collapsed ? "Выйти" : undefined}
          >
            <LogOut size={17} />
            {!collapsed && <span>Выйти</span>}
          </button>

          {user && (
            <NavLink to="/profile" className="profile-row" title={user.full_name}>
              <AvatarSquare name={user.full_name} size="sm" tone="blue" />
              {!collapsed && (
                <div className="profile-copy">
                  <strong>{formatShortFio(user.full_name)}</strong>
                  <span>{getRoleLabel(user.role_name)}</span>
                </div>
              )}
            </NavLink>
          )}
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-button mobile-menu-button"
              onClick={() => setMobileOpen(true)}
              aria-label="Открыть разделы"
            >
              <Menu size={19} />
            </button>
            <span className="mobile-brand">СДО МИРЭА</span>
            <nav className="breadcrumbs" aria-label="Навигационная цепочка">
              <span>{cabinetPrefix}</span>
              <span className="crumb-separator">›</span>
              <strong>{currentPageLabel}</strong>
            </nav>
          </div>

          <div className="topbar-actions">
            {actions}

            <div className="topbar-search-wrap" ref={searchRef}>
              <div className="topbar-search">
                <span className="search-symbol" aria-hidden="true" />
                <input
                  type="search"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  onFocus={() => {
                    if (searchText.trim().length >= 2) setSearchOpen(true);
                  }}
                  placeholder="Поиск по курсам"
                  aria-label="Поиск по курсам"
                />
              </div>

              {searchOpen && (
                <div className="topbar-popover" role="listbox" aria-label="Результаты поиска">
                  <div className="popover-head">
                    <strong>Результаты поиска</strong>
                    {searching && <span className="muted">Ищем…</span>}
                  </div>
                  {!hasSearchHits && !searching && (
                    <div className="popover-empty">По запросу «{searchText.trim()}» ничего не найдено</div>
                  )}
                  {searchResults && hasSearchHits && (
                    <div className="popover-list">
                      {searchResults.disciplines.length > 0 && (
                        <>
                          <div className="search-section-label">Дисциплины</div>
                          {searchResults.disciplines.map((d) => (
                            <button
                              key={`d-${d.id}`}
                              type="button"
                              className="popover-item"
                              onClick={() =>
                                openSearchTarget(
                                  role === "teacher"
                                    ? `/teacher/disciplines/${d.id}`
                                    : role === "admin"
                                      ? "/admin"
                                      : `/student/disciplines/${d.id}`,
                                )
                              }
                            >
                              <BookOpen size={15} />
                              <div>
                                <strong>{d.name}</strong>
                                <small>{d.description || "Учебная дисциплина"}</small>
                              </div>
                            </button>
                          ))}
                        </>
                      )}

                      {searchResults.tasks.length > 0 && (
                        <>
                          <div className="search-section-label">Учебные работы</div>
                          {searchResults.tasks.map((t) => (
                            <button
                              key={`t-${t.id}`}
                              type="button"
                              className="popover-item"
                              onClick={() =>
                                openSearchTarget(
                                  role === "teacher"
                                    ? `/teacher/disciplines/${t.discipline_id}`
                                    : `/student/work/${t.id}`,
                                )
                              }
                            >
                              <CheckSquare size={15} />
                              <div>
                                <strong>{t.title}</strong>
                                <small>{t.discipline_name}</small>
                              </div>
                            </button>
                          ))}
                        </>
                      )}

                      {searchResults.materials.length > 0 && (
                        <>
                          <div className="search-section-label">Материалы</div>
                          {searchResults.materials.map((m) => (
                            <button
                              key={`m-${m.id}`}
                              type="button"
                              className="popover-item"
                              onClick={() =>
                                openSearchTarget(
                                  role === "teacher"
                                    ? `/teacher/disciplines/${m.discipline_id}`
                                    : `/student/disciplines/${m.discipline_id}`,
                                )
                              }
                            >
                              <FileText size={15} />
                              <div>
                                <strong>{m.title}</strong>
                                <small>{m.discipline_name}</small>
                              </div>
                            </button>
                          ))}
                        </>
                      )}

                      {searchResults.submissions.length > 0 && role === "teacher" && (
                        <>
                          <div className="search-section-label">Работы студентов</div>
                          {searchResults.submissions.map((s) => (
                            <button
                              key={`s-${s.id}`}
                              type="button"
                              className="popover-item"
                              onClick={() => openSearchTarget(`/teacher/submissions/${s.id}`)}
                            >
                              <ClipboardCheck size={15} />
                              <div>
                                <strong>{s.task_title}</strong>
                                <small>{s.student_name} · {s.discipline_name}</small>
                              </div>
                            </button>
                          ))}
                        </>
                      )}
                    </div>
                  )}
                  <div className="search-kbd-foot">
                    <span><kbd>↑</kbd> <kbd>↓</kbd> Выбор</span>
                    <span><kbd>Enter</kbd> Открыть</span>
                    <span><kbd>Esc</kbd> Закрыть</span>
                  </div>
                </div>
              )}
            </div>

            <div className="topbar-notif-wrap" ref={notifRef}>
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
                {unreadCount > 0 && <span className="notif-dot">{unreadCount > 9 ? "9+" : unreadCount}</span>}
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

            {role !== "admin" && (
              <button
                type="button"
                className="icon-button mobile-only"
                onClick={() => navigate(role === "teacher" ? "/teacher/schedule" : "/student/schedule")}
                aria-label="Расписание"
              >
                <CalendarDays size={18} />
              </button>
            )}
          </div>
        </header>

        <main className="page-content">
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
              className={({ isActive }) => `mobile-tab${isActive ? " active" : ""}`}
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
