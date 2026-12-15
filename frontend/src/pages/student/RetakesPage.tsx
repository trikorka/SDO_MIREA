
import { Link } from "react-router-dom";
import { AlertTriangle, CalendarDays } from "lucide-react";
import { api } from "../../lib/api";
import { useResource } from "../../lib/hooks";

import { formatDateTime, formatDayMonthTile, getRetakeReasonLabel } from "../../lib/format";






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
