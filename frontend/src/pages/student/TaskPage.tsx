import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ChevronLeft, ChevronRight, FileText, Trash2, Upload, ClipboardList, ClipboardCheck, MessageCircle, Paperclip } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { useResource } from "../../lib/hooks";

import { formatDateTime, getReviewLabel, taskTitle, quantity } from "../../lib/format";
import type { SubmissionComment } from "../../lib/types";
import { AcademicTags, AttachmentRow, MarkdownPreview, ToastBanner } from "../../components/ui/FigmaUI";
import { reviewBadgeClass } from "./pageHelpers";



export function StudentTaskPage() {
  const { taskId } = useParams();
  const id = Number(taskId);
  const taskRes = useResource(() => api.student.task(id), [id]);
  const subsRes = useResource(() => api.student.submissions(), [id]);
  const allTasksRes = useResource(
    () => (taskRes.data ? api.student.tasks(taskRes.data.discipline_id) : Promise.resolve([])),
    [taskRes.data?.discipline_id],
  );

  const submission = useMemo(
    () => (subsRes.data ?? []).find((s) => s.task_id === id) ?? null,
    [subsRes.data, id],
  );

  const [comments, setComments] = useState<SubmissionComment[]>([]);
  const [textAnswer, setTextAnswer] = useState("");
  const [editorTab, setEditorTab] = useState<"edit" | "preview">("edit");
  const [files, setFiles] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [commentText, setCommentText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ title: string; subtitle?: string; tone?: "success" | "error" } | null>(null);
  useEffect(()=>{if(taskRes.data&&!subsRes.loading&&window.location.hash==="#answer")document.getElementById("answer")?.scrollIntoView({block:"center"});},[taskRes.data,subsRes.loading]);
  const dragDepth = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const submittingLock = useRef(false);

  const loadHistory = useCallback(async (subId: number) => {
    try {
      setComments(await api.submissions.comments(subId));
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (submission) {
      setTextAnswer(submission.text_answer ?? "");
      void loadHistory(submission.id);
    } else {
      setTextAnswer("");
      setComments([]);
    }
  }, [id, submission?.id, loadHistory]);
  useEffect(()=>{setFiles([]);setUploadError(null);setEditorTab("edit");},[id]);

  const siblingTasks = allTasksRes.data ?? [];
  const currentIdx = siblingTasks.findIndex((t) => t.id === id);
  const prevTask = currentIdx > 0 ? siblingTasks[currentIdx - 1] : null;
  const nextTask = currentIdx >= 0 && currentIdx < siblingTasks.length - 1 ? siblingTasks[currentIdx + 1] : null;

  function pickFiles(newFiles: File[]) {
    setUploadError(null);
    const policy=taskRes.data; if(!policy)return;
    if(files.length+newFiles.length>(policy.upload_max_files??5)){setUploadError(`Можно прикрепить не более ${policy.upload_max_files??5} файлов.`);return;}
    for(const f of newFiles){if(f.size>(policy.upload_max_bytes??104857600)){setUploadError(`Файл превышает допустимый размер ${(policy.upload_max_bytes??104857600)/1048576} МБ.`);return;}if(!(policy.upload_extensions??[".mp4",".pdf",".zip"]).some(ext=>f.name.toLowerCase().endsWith(ext))){setUploadError("Этот формат файла не поддерживается.");return;}if(!f.size){setUploadError("Файл пуст.");return;}}
    setFiles(previous=>[...previous,...newFiles]);
  }
  function handleDrop(e:DragEvent<HTMLDivElement>){
    e.preventDefault();
    dragDepth.current=0;
    setDragActive(false);
    if (!submitting && e.dataTransfer.files.length) pickFiles(Array.from(e.dataTransfer.files));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submittingLock.current || subsRes.loading || subsRes.error || (submission && submission.review_status !== "revision_requested")) return;
    setUploadError(null);
    if (!files.length && !textAnswer.trim()) {
      setUploadError("Добавьте текстовый ответ или прикрепите файл.");
      return;
    }
    submittingLock.current = true;
    setSubmitting(true);
    try {
      const result = await api.student.submitTask(id, { files, textAnswer });
      setFiles([]);
      await Promise.all([taskRes.reload(), subsRes.reload()]);
      await loadHistory(result.id);
      setToast({
        title: "Работа отправлена",
        subtitle: "Ответ передан на проверку",
        tone: "success",
      });
    } catch (err) {
      setUploadError(err instanceof ApiError ? err.message : "Не удалось отправить работу.");
    } finally {
      submittingLock.current = false;
      setSubmitting(false);
    }
  }

  async function handleAddComment(e: FormEvent) {
    e.preventDefault();
    if (!submission || !commentText.trim()) return;
    try {
      await api.submissions.addComment(submission.id, commentText.trim());
      setCommentText("");
      await loadHistory(submission.id);
    } catch (err) {
      setToast({ title: "Ошибка", subtitle: err instanceof ApiError ? err.message : "Не удалось отправить комментарий", tone: "error" });
    }
  }

  if (taskRes.loading) return <div className="state-box">Загружаем задание…</div>;
  if (taskRes.error || !taskRes.data) return <div className="state-box state-error">{taskRes.error || "Задание не найдено"}</div>;

  if (subsRes.loading) return <div className="state-box">Проверяем статус отправки…</div>;
  if (subsRes.error) return <div className="state-box state-error">{subsRes.error}<button className="button button-secondary" onClick={subsRes.reload}>Повторить</button></div>;
  const task = taskRes.data;
  const formats=(task.upload_extensions??[".mp4",".pdf",".zip"]).map(e=>e.slice(1).toUpperCase()).join(", ");
  const maxSize=(task.upload_max_bytes??104857600)/1048576;
  const maxFiles=task.upload_max_files??5;
  const canSubmit = !subsRes.loading && !subsRes.error && (!submission || submission.review_status === "revision_requested");

  return (
    <>
      <div className="task-nav-bar">
        <div className="back-link-row" style={{ margin: 0 }}>
          <Link to={`/student/disciplines/${task.discipline_id}?tab=tasks`}>
            <ArrowLeft size={18} /> <span className="desktop-only">К учебным работам</span><span className="mobile-only">{canSubmit?"Назад":"К учебным работам"}</span>
          </Link>
        </div>
        <div className="inline-actions desktop-only">
          {prevTask && (
            <Link to={`/student/work/${prevTask.id}`} className="button button-quiet button-small">
              <ChevronLeft size={14} /> {taskTitle(prevTask.title)}
            </Link>
          )}
          {nextTask && (
            <Link to={`/student/work/${nextTask.id}`} className="button button-quiet button-small">
              {taskTitle(nextTask.title)} <ChevronRight size={14} />
            </Link>
          )}
        </div>
      </div>

      <div className="page-heading">
        <div>
          <div className="task-title-line"><h1>{taskTitle(task.title)}</h1><span className={`${reviewBadgeClass(submission?.review_status??task.submission_status)} desktop-only`}>{getReviewLabel(submission?.review_status??task.submission_status)}</span></div>
          <div className="task-title-meta"><span className={`${reviewBadgeClass(submission?.review_status??task.submission_status)} mobile-only`}>{getReviewLabel(submission?.review_status??task.submission_status)}</span><Link className="kit-link" to={`/student/disciplines/${task.discipline_id}`}>{task.discipline_name}</Link><span className="desktop-only"><AcademicTags data={task}/></span></div>
        </div>

      </div>

      <div className="content-grid task-detail-grid">
        <div className="form-stack">
          <section className="card task-description">
            <div className="card-header">
              <div className="card-heading"><span className="card-icon"><ClipboardList size={20}/></span><h2>Задание</h2></div>
            </div>
            {task.assignment_title&&<strong className="assignment-title">{task.assignment_title}</strong>}<p>{task.description || "Описание задания не указано."}</p>
            <div className="mobile-only mobile-max-score"><span>Максимальная оценка</span><strong>{quantity(task.max_score,"балл","балла","баллов")}</strong></div>{task.examples?.map(ex=><a key={ex.url} className="button button-secondary button-small" href={ex.url} target="_blank" rel="noreferrer">{ex.title}</a>)}
          </section>

          <section className="card" id="answer">
            <div className="card-header">
              <div className="card-heading"><span className="card-icon"><Upload size={20}/></span><h2>Мой ответ</h2></div>
            </div>

            {submission?.review_status === "revision_requested" && (
              <div className="notice notice-warning">
                Преподаватель вернул работу на доработку. Исправьте ответ и отправьте повторную попытку.
              </div>
            )}

            {canSubmit ? (
              <form id="student-answer-form" className="form-stack" onSubmit={handleSubmit}>
                <div className="task-markdown"><label className="field-label desktop-only">Текст ответа</label><div className="task-editor-box"><div className="md-tabs" role="tablist">
                    <button type="button" className={editorTab === "edit" ? "active" : ""} onClick={() => setEditorTab("edit")}>
                      Текст
                    </button>
                    <button type="button" className={editorTab === "preview" ? "active" : ""} onClick={() => setEditorTab("preview")}>
                      Предпросмотр
                    </button><small>Markdown</small>
                  </div>
                  {editorTab === "edit" ? (
                    <textarea
                      className="textarea-input"
                      rows={5}
                      value={textAnswer}
                      onChange={(e) => setTextAnswer(e.target.value)}
                      placeholder="Напишите ответ…"
                    />
                  ) : (
                    <MarkdownPreview text={textAnswer} />
                  )}</div>
                </div>

                <input hidden ref={fileInputRef} type="file" multiple accept={(task.upload_extensions??[".mp4",".pdf",".zip"]).join(",")}
                  onChange={e=>{pickFiles(Array.from(e.target.files??[]));e.target.value="";}}/>
                {(!files.length || dragActive) && <div
                  className={`upload-zone${dragActive ? " drag-active" : ""}${uploadError ? " has-error" : ""}`}
                  onDragEnter={e=>{if(e.dataTransfer.types.includes("Files")){e.preventDefault();dragDepth.current+=1;setDragActive(true);}}}
                  onDragOver={e=>{if(e.dataTransfer.types.includes("Files")){e.preventDefault();e.dataTransfer.dropEffect=submitting?"none":"copy";}}}
                  onDragLeave={()=>{dragDepth.current=Math.max(0,dragDepth.current-1);if(!dragDepth.current)setDragActive(false);}}
                  onDrop={handleDrop}
                  aria-describedby="upload-policy"
                >
                  <img className="kit-upload-icon" src={dragActive?"/brand/upload-active.svg":"/brand/upload.svg"} alt=""/>
                  <strong className="desktop-only">{dragActive?"Отпустите файл для загрузки":"Перетащите файл или выберите его"}</strong>
                  <strong className="mobile-only">{dragActive?"Отпустите файл для загрузки":"Приложите файл"}</strong>
                  <span id="upload-policy">{formats} · до {maxSize} МБ на файл · до {maxFiles} файлов</span>
                  <button disabled={submitting} type="button" className="button button-primary" onClick={()=>fileInputRef.current?.click()}>
                    Выбрать файл
                  </button>
                </div>}

                {uploadError && <div className="notice notice-error" role="alert">{uploadError}</div>}
                {files.length>0&&<div className="kit-selected-files">
                  {files.map((f,i)=><div className="file-selected" key={`${f.name}-${i}`}>
                    <span className="kit-icon"><FileText size={20} strokeWidth={1.5}/></span>
                    <div><strong>{f.name}</strong><small>{f.name.split(".").pop()?.toUpperCase()} · {(f.size/1048576).toLocaleString("ru-RU",{maximumFractionDigits:2})} МБ</small></div>
                    <button disabled={submitting} type="button" className="icon-button" onClick={()=>setFiles(prev=>prev.filter((_,idx)=>idx!==i))} aria-label={`Удалить ${f.name}`}><Trash2 size={16} strokeWidth={1.5}/></button>
                  </div>)}
                  <small>{files.length} из {maxFiles} файлов · до {maxSize} МБ на файл · {formats}</small>
                  <button type="button" className="button button-secondary button-small" disabled={submitting||files.length>=maxFiles} onClick={()=>fileInputRef.current?.click()}><Paperclip size={16} strokeWidth={1.5}/>Добавить файл</button>
                </div>}

                <div className="card-actions-end desktop-only">
                  <button type="submit" className="button button-primary" disabled={submitting||(!files.length&&!textAnswer.trim())}>
                    {submitting ? "Отправляем…" : submission ? "Отправить исправление" : "Отправить работу"}
                  </button>
                </div>
              </form>
            ) : (
              <div className="form-stack">
                {submission?.text_answer && (
                  <div className="text-answer-box">
                    <MarkdownPreview text={submission.text_answer} />
                  </div>
                )}
                {(submission?.attachments??[]).map(f=><AttachmentRow key={f.id} file={f}/>)}
              </div>
            )}
          </section>

          {(<section className="card task-comments">
              <div className="card-header">
                <div className="card-heading"><span className="card-icon"><MessageCircle size={20}/></span><h2>Комментарии</h2></div>
              </div>
              {comments.length === 0 ? (
                <p className="muted" style={{ marginTop: 0 }}>Комментариев пока нет.</p>
              ) : (
                <div className="comments-list">
                  {comments.map((c) => (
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
              <form className="comment-form" onSubmit={handleAddComment}>
                <input
                  type="text"
                  className="text-input"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Написать комментарий…" disabled={!submission}
                />
                <button type="submit" className="button button-primary button-small" disabled={!submission||!commentText.trim()}>
                  Отправить
                </button>
              </form>
            </section>
          )}
        </div>

        <div className={`form-stack task-side${canSubmit?" task-side-unsubmitted":""}`}>
          <section className="card">
            <div className="card-header">
              <div className="card-heading"><span className="card-icon"><FileText size={20}/></span><h2>Сведения о работе</h2></div>
            </div>
            <div className="stats-list">
              <div><span>Максимальная оценка</span><strong>{quantity(task.max_score,"балл","балла","баллов")}</strong></div><div><span>Проходной балл</span><strong>{task.passing_score??"Не указан"}</strong></div><div><span>Срок сдачи</span><strong>{formatDateTime(task.deadline)}</strong></div><div><span>Формат</span><strong>{task.format??"Учебная работа"}</strong></div><div><span>Последнее изменение</span><strong>{submission?formatDateTime(submission.submitted_at):"—"}</strong></div>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div className="card-heading"><span className="card-icon"><ClipboardCheck size={20}/></span><h2>Оценка и отзыв</h2></div>
            </div>
            {submission?.score != null ? (
              <div className="grade-detail-box">
                <div className="grade-big">
                  <strong>{submission.score}</strong> <span>/ {quantity(task.max_score,"балл","балла","баллов")}</span>
                </div>
                {submission.grade_comment && <p className="muted" style={{ margin: 0 }}>{submission.grade_comment}</p>}
              </div>
            ) : (
              <div className="task-grade-empty"><ClipboardCheck size={30}/><strong>{submission?"Оценки пока нет":"Отправьте ответ для оценки"}</strong><small>{submission?"Оценка появится после проверки":"Оценка появится после отправки и проверки"}</small><hr/><small>Отзыв преподавателя пока отсутствует</small></div>
            )}
          </section>
        </div>
      </div>

      <div className="mobile-only mobile-action-bar">{canSubmit?(files.length||textAnswer.trim()?<button form="student-answer-form" type="submit" className="button button-primary button-wide" disabled={submitting}>Отправить работу</button>:<button type="button" className="button button-primary button-wide" onClick={()=>fileInputRef.current?.click()}>Выбрать файл</button>):<Link className="button button-primary button-wide" to={`/student/disciplines/${task.discipline_id}?tab=tasks`}>К учебным работам</Link>}</div>
      <ToastBanner toast={toast} onClose={() => setToast(null)} />
    </>
  );
}
