import { getReviewLabel, getAttendanceLabel } from "../../lib/format";

export function StatusBadge({ status }: { status: string | null | undefined }) {
  const tone =
    status === "reviewed"
      ? "success"
      : status === "revision_requested"
        ? "warning"
        : status === "in_review"
          ? "violet"
          : status === "submitted"
            ? "primary"
            : "muted";
  return <span className={`badge badge-${tone}`}>{getReviewLabel(status)}</span>;
}

export function AttendanceBadge({ status }: { status: string | null | undefined }) {
  const tone =
    status === "present"
      ? "success"
      : status === "excused"
        ? "primary"
        : status === "absent"
          ? "danger"
          : "muted";
  return <span className={`badge badge-${tone}`}>{getAttendanceLabel(status)}</span>;
}
