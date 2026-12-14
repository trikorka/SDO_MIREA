export function formatDate(value: string | null | undefined, options?: Intl.DateTimeFormatOptions) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("ru-RU", options ?? { day: "numeric", month: "long" }).format(date);
}

export function formatDateTime(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatTime(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" }).format(date);
}

export function formatTimeRange(value: string | null | undefined, durationMinutes = 90) {
  if (!value) return "—";
  const start = new Date(value);
  if (Number.isNaN(start.getTime())) return "—";
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  const fmt = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" });
  return `${fmt.format(start)}–${fmt.format(end)}`;
}

export function formatShortDate(value: string | null | undefined) {
  return formatDate(value, { day: "2-digit", month: "short" }).replace(".", "");
}

export function formatNumericDayMonth(value: string | null | undefined) {
  return formatDate(value, { day: "2-digit", month: "2-digit" });
}

export function formatDayMonthTile(value: string | null | undefined): { day: string; month: string } {
  if (!value) return { day: "—", month: "" };
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { day: "—", month: "" };
  const day = new Intl.DateTimeFormat("ru-RU", { day: "2-digit" }).format(date);
  const month = new Intl.DateTimeFormat("ru-RU", { month: "short" })
    .format(date)
    .replace(".", "")
    .slice(0, 3)
    .toLocaleUpperCase("ru-RU");
  return { day, month };
}

export function formatFullRussianDate(date: Date = new Date()) {
  const raw = new Intl.DateTimeFormat("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
  return raw.charAt(0).toLocaleUpperCase("ru-RU") + raw.slice(1);
}

export function formatShortFio(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return fullName;
  const surname = parts[0];
  const inits = parts
    .slice(1, 3)
    .map((p) => `${p[0]?.toLocaleUpperCase("ru-RU") ?? ""}.`)
    .join(" ");
  return `${surname} ${inits}`.trim();
}

export function formatGreetingName(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 3) return `${parts[1]} ${parts[2]}`;
  if (parts.length === 2) return parts[1];
  return fullName;
}

export function initials(fullName: string) {
  return fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toLocaleUpperCase("ru-RU") ?? "")
    .join("");
}

export function getLessonTypeTag(topic: string): "ЛК" | "ПР" | "ЛР" {
  const lower = topic.toLocaleLowerCase("ru-RU");
  if (lower.includes("лаб") || lower.includes("лр")) return "ЛР";
  if (lower.includes("практ") || lower.includes("семинар") || lower.includes("пр")) return "ПР";
  return "ЛК";
}

export function getRoleLabel(role: string) {
  const labels: Record<string, string> = {
    student: "Студент",
    teacher: "Преподаватель",
    admin: "Администратор",
  };
  return labels[role] ?? role;
}

export function getReviewLabel(status: string | null | undefined) {
  const labels: Record<string, string> = {
    submitted: "Отправлена",
    in_review: "На проверке",
    reviewed: "Проверена",
    revision_requested: "На доработку",
  };
  return status ? labels[status] ?? status : "Не сдано";
}

export function getAttendanceLabel(status: string | null | undefined) {
  if (status === "present") return "Был";
  if (status === "excused") return "Уваж. причина";
  if (status === "absent") return "Отсутствовал";
  return "Не отмечен";
}

export function getEventTypeLabel(eventType: string | null | undefined) {
  const labels: Record<string, string> = {
    general: "Общее",
    exam: "Экзамен",
    retake: "Пересдача",
    consultation: "Консультация",
    deadline: "Рубеж",
    olympiad: "Олимпиада",
  };
  return eventType ? labels[eventType] ?? eventType : "Мероприятие";
}

export function getRetakeReasonLabel(reason: string) {
  const labels: Record<string, string> = {
    revision_requested: "Возвращена на доработку",
    low_score: "Низкий балл (< 60%)",
    overdue: "Просроченный дедлайн",
  };
  return labels[reason] ?? reason;
}

export function getAttendanceRate(present: number, total: number) {
  return total ? Math.round((present / total) * 100) : 0;
}

export function getDeadlineCountdown(iso: string) {
  const diffMs = new Date(iso).getTime() - Date.now();
  const hours = Math.round(diffMs / 3_600_000);
  if (hours < 0) return { label: "Просрочено", tone: "danger" as const };
  if (hours < 24) return { label: `Через ${Math.max(1, hours)} ч`, tone: "warning" as const };
  const days = Math.ceil(hours / 24);
  if (days <= 3) return { label: `Через ${days} дн.`, tone: "warning" as const };
  return { label: formatShortDate(iso), tone: "neutral" as const };
}
