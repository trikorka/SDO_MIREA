import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, ClipboardCheck } from "lucide-react";
import { api } from "../../lib/api";
import { quantity } from "../../lib/format";
import { useResource } from "../../lib/hooks";
import { Widget, Empty } from "../../components/ui/DashboardUI";
import { AcademicTags } from "../../components/ui/FigmaUI";

export function TeacherSubmissionsPage() {
  const [params, setParams] = useSearchParams();
  const selected = params.get("discipline_id") ?? "";
  const result = useResource(() => api.teacher.dashboard(), []);
  const disciplines = result.data?.disciplines ?? [];
  const unique = disciplines.filter((d,i)=>disciplines.findIndex(x=>x.discipline_id===d.discipline_id)===i);
  const pending = (result.data?.submissions ?? []).filter(s=>["submitted","in_review"].includes(s.review_status));
  const visible = unique.filter(d=>(!selected||String(d.discipline_id)===selected)&&pending.some(s=>s.discipline_id===d.discipline_id));
  const count = pending.filter(s=>!selected||String(s.discipline_id)===selected).length;
  return <>
    <div className="back-link-row"><Link to="/teacher"><ArrowLeft size={16}/> На главную</Link></div>
    <div className="page-heading"><h1>На проверку</h1></div>
    {result.loading ? <div className="state-box">Загрузка…</div> : result.error ? <div className="state-box state-error">{result.error}<button className="button button-secondary" onClick={result.reload}>Повторить</button></div> :
      <Widget title="Дисциплины" icon={ClipboardCheck} className="kit-page-widget teacher-queue-page"
        action={<span className="status-badge status-neutral">{quantity(count,"ответ","ответа","ответов")}</span>}>
        <select className="text-input" aria-label="Дисциплина" value={selected} onChange={e=>setParams(e.target.value?{discipline_id:e.target.value}:{})}>
          <option value="">Все дисциплины</option>{unique.map(d=><option value={d.discipline_id} key={d.discipline_id}>{d.discipline_name}</option>)}
        </select>
        {visible.length ? visible.map(d=><Link className="kit-item kit-queue-card" key={d.discipline_id} to={`/teacher/disciplines/${d.discipline_id}`}>
          <AcademicTags data={d}/><div className="kit-row-between"><strong>{d.discipline_name}</strong><span className="kit-inline"><b>{pending.filter(s=>s.discipline_id===d.discipline_id).length}</b><ArrowUpRight size={16}/></span></div>
          <div className="kit-inline">{disciplines.filter(a=>a.discipline_id===d.discipline_id).map(a=><span className="status-badge status-neutral" key={a.group_id}>{a.group_name} · {pending.filter(s=>s.discipline_id===d.discipline_id&&s.group_id===a.group_id).length}</span>)}</div>
        </Link>) : <Empty>Нет ответов на проверке</Empty>}
        {selected && <button className="button button-secondary" onClick={()=>setParams({})}>Сбросить фильтр</button>}
      </Widget>}
  </>;
}
