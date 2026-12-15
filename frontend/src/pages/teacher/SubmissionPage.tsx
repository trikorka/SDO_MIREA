import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { useResource } from "../../lib/hooks";
import { formatDateTime, getReviewLabel } from "../../lib/format";

import { AcademicTags, AttachmentRow, AvatarSquare, MarkdownPreview, ToastBanner } from "../../components/ui/FigmaUI";
import { reviewBadgeClass } from "./pageHelpers";



export function TeacherSubmissionPage() {
  const { submissionId } = useParams();
  const id = Number(submissionId);
  const res = useResource(() => api.teacher.submission(id), [id]);

  const [score, setScore] = useState<string>("");
  const [comment, setComment] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ title: string; subtitle?: string; tone?: "success" | "error" } | null>(null);

  useEffect(() => {
    if (res.data) {
      setScore(res.data.score != null ? String(res.data.score) : "");
      setComment(res.data.grade_comment ?? "");
    }
  }, [res.data?.id, res.data?.score, res.data?.grade_comment]);

  async function submitReview(status: "in_review" | "reviewed" | "revision_requested") {
    if (!res.data) return;
    setBusy(true);
    try {
      const parsedScore = score.trim() === "" ? null : Number(score);
      if (status === "reviewed" && (parsedScore === null || !Number.isFinite(parsedScore) || parsedScore<0 || parsedScore>(res.data.max_score??100))) {
        setToast({ title: "Проверьте оценку", subtitle: `Введите балл от 0 до ${res.data.max_score??100}.`, tone: "error" });
        return;
      }
      await api.teacher.reviewSubmission(id, {
        review_status: status,
        score: status === "reviewed" ? parsedScore : undefined,
        comment: comment.trim() || undefined,
      });
      await res.reload();
      setToast({
        title: status === "reviewed" ? "Работа принята" : status === "revision_requested" ? "Отправлено на доработку" : "Статус обновлён",
        tone: "success",
      });
    } catch (err) {
      setToast({ title: "Ошибка проверки", subtitle: err instanceof ApiError ? err.message : "Попробуйте снова", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  if (res.loading) return <div className="state-box">Загружаем работу студента…</div>;
  if (res.error || !res.data) return <div className="state-box state-error">{res.error || "Работа не найдена"}</div>;

  const sub = res.data;

  return (
    <>
      <div className="back-link-row">
        <Link to={`/teacher/disciplines/${sub.discipline_id}?tab=tasks&task_id=${sub.task_id}${sub.group_id?`&group_id=${sub.group_id}`:""}`}><ArrowLeft size={14} /> К ответам студентов</Link>
      </div>

      <div className="page-heading">
        <div>
          <div className="task-title-line"><h1>{sub.task_title}</h1><span className={reviewBadgeClass(sub.review_status)}>{getReviewLabel(sub.review_status)}</span></div>
          <div className="task-title-meta"><Link className="kit-link" to={`/teacher/disciplines/${sub.discipline_id}`}>{sub.discipline_name}</Link><AcademicTags data={sub}/></div>
        </div>

      </div>

      <div className="content-grid task-detail-grid">
        <div className="form-stack">
          <section className="card task-description">
            <div className="card-header"><div className="card-heading"><h2>Задание</h2></div></div>
            <p>{sub.task_description || "Описание задания отсутствует."}</p>{sub.examples?.map(ex=><a key={ex.url} className="button button-secondary button-small" href={ex.url} target="_blank" rel="noreferrer">{ex.title}</a>)}
          </section>

          <section className="card">
            <div className="card-header">
              <div className="card-heading"><h2>Ответ студента</h2></div>
            </div>
            {sub.text_answer && (
              <div className="text-answer-box">
                <MarkdownPreview text={sub.text_answer} />
              </div>
            )}
            {(sub.attachments??[]).map(file=><AttachmentRow key={file.id} file={file}/>)}
            {!sub.text_answer&&!sub.attachments?.length&&<p className="muted">Вложения отсутствуют.</p>}
          </section>

          <section className="card">
            <div className="card-header"><div className="card-heading"><h2>Комментарии</h2></div></div>
            {(sub.comments?.length ?? 0) === 0 ? (
              <p className="muted" style={{ marginTop: 0 }}>Комментариев пока нет.</p>
            ) : (
              <div className="comments-list">
                {sub.comments?.map((c) => (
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
          </section>
        </div>

        <div className="form-stack">
          <section className="card">
            <div className="submission-student" style={{ marginBottom: 0 }}>
              <AvatarSquare name={sub.student_name} size="md" tone="blue" />
              <div>
                <strong>{sub.student_name}</strong>
                <small>{sub.group_name}</small>
              </div>
              <span className="status-badge status-info" style={{ marginLeft: "auto" }}>Студент</span>
            </div>
          </section>

          <section className="card">
            <div className="card-header"><div className="card-heading"><h2>Сведения о работе</h2></div></div>
            <div className="stats-list">
              <div><span>Статус</span><strong>{getReviewLabel(sub.review_status)}</strong></div><div><span>Максимальная оценка</span><strong>{sub.max_score??"—"} баллов</strong></div><div><span>Отправлено</span><strong>{formatDateTime(sub.submitted_at)}</strong></div><div><span>Формат</span><strong>{sub.format??"Учебная работа"}</strong></div><div><span>Вложения</span><strong>{sub.attachments?.length??0}</strong></div>
            </div>
          </section>

          <section className="card">
            <div className="card-header"><div className="card-heading"><h2>Проверка работы</h2></div></div>
            <div className="form-stack">
              <label className="field-label">
                Оценка из {sub.max_score ?? 0} баллов
                <input
                  type="number"
                  min={0}
                  max={sub.max_score ?? 100}
                  step="0.5"
                  value={score}
                  onChange={(e) => setScore(e.target.value)}
                  placeholder={`Введите балл от 0 до ${sub.max_score??0}`}
                />
              </label>

              <label className="field-label">Комментарий студенту<textarea className="textarea-input" rows={5} value={comment} onChange={e=>setComment(e.target.value)} placeholder="Напишите отзыв о работе"/></label>
              <div className="review-actions"><button type="button" className="button button-secondary" disabled={busy} onClick={()=>submitReview("revision_requested")}>Вернуть на доработку</button><button type="button" className="button button-primary" disabled={busy||!score.trim()} onClick={()=>submitReview("reviewed")}>Принять работу</button></div>
            </div>
          </section>
        </div>
      </div>

      <ToastBanner toast={toast} onClose={() => setToast(null)} />
    </>
  );
}
