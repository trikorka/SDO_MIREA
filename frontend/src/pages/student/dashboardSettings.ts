import type { DashboardSetting } from "../../lib/types";

export const TITLES: Record<string,string> = { schedule: "Расписание", upcoming_tasks: "Дедлайны", events: "Мероприятия", disciplines: "Дисциплины", notifications: "Уведомления", attendance: "Посещаемость", grades: "Оценки" };
const DEFAULT_ORDER = ["schedule", "upcoming_tasks", "events", "disciplines", "notifications", "attendance", "grades"];
export function settingsFor(blocks: DashboardSetting[]): DashboardSetting[] {
  const sorted = [...blocks].sort((a,b) => a.position-b.position);
  // The backend's original uncustomized order predates the Figma dashboard.
  const original = ["disciplines", "upcoming_tasks", "grades", "attendance", "schedule", "events", "notifications"];
  if (sorted.every((b,i) => b.block_key===original[i] && b.is_visible && Object.keys(b.settings).length===0)) {
    return DEFAULT_ORDER.flatMap((key,i) => {const b=sorted.find(x=>x.block_key===key); return b ? [{...b, position:i+1, is_visible: !["attendance","grades"].includes(key)}] : [];});
  }
  return sorted;
}
