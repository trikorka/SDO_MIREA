import { BookOpen } from "lucide-react";
import { api } from "../../lib/api";
import { useResource } from "../../lib/hooks";
import { Widget, DisciplineCard } from "../../components/ui/DashboardUI";
export function StudentDisciplinesPage(){const res=useResource(()=>api.student.disciplines(),[]);return <><div className="page-heading"><h1>Мои дисциплины</h1></div>{res.loading?<div className="state-box">Загрузка…</div>:res.error?<div className="state-box state-error">{res.error}</div>:<Widget title="Дисциплины" icon={BookOpen} action={<span className="status-badge status-neutral">{res.data?.length??0} курсов</span>} className="kit-page-widget"><div className="kit-disciplines">{res.data?.map(d=><DisciplineCard key={d.id} data={d}/>)}</div></Widget>}</>;}
