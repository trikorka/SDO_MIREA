




import { formatDate } from "../../lib/format";
import type { ScheduleItem } from "../../lib/types";


export function reviewBadgeClass(status: string | null | undefined) {
  if (status === "reviewed") return "status-badge status-success";
  if (status === "revision_requested") return "status-badge status-danger";
  if (status === "in_review") return "status-badge status-info";
  if (status === "submitted") return "status-badge status-warning";
  return "status-badge status-neutral";
}

export function groupScheduleByDay(items: ScheduleItem[]) {
  const map = new Map<string, ScheduleItem[]>();
  for (const item of items) {
    const key = formatDate(item.starts_at, { weekday: "long", day: "numeric", month: "long" });
    const list = map.get(key) ?? [];
    list.push(item);
    map.set(key, list);
  }
  return Array.from(map.entries());
}
