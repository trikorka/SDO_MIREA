
import { Link } from "react-router-dom";
import { FileText } from "lucide-react";
import { api } from "../../lib/api";
import { useResource } from "../../lib/hooks";

import { formatDateTime, getReviewLabel } from "../../lib/format";


import { reviewBadgeClass } from "./pageHelpers";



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
