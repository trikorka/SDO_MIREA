import { Link } from "react-router-dom";
import { ClipboardCheck, FileText, ChevronRight } from "lucide-react";
import { api } from "../../lib/api";
import { useResource } from "../../lib/hooks";
import { Widget, DataRow } from "../../components/ui/DashboardUI";
export function StudentAttendancePage(){const res=useResource(()=>api.student.disciplines(),[]);return <><div className="page-heading"><h1>Посещения</h1></div>{res.loading?<div className="state-box">Загрузка…</div>:res.error?<div className="state-box state-error">{res.error}</div>:<Widget title="За семестр" icon={ClipboardCheck} action={<span className="status-badge status-neutral">{res.data?.length??0} курса</span>} className="kit-page-widget">{res.data?.map(d=><Link key={d.id} to={`/student/disciplines/${d.id}?tab=attendance`}><DataRow icon={FileText} tone="violet" title={d.name} subtitle={d.attendance_total?`${d.attendance_present??0} из ${d.attendance_total} занятий · ${d.attendance_percent}%`:"Занятий пока нет"} aside={<ChevronRight size={16}/>}/></Link>)}</Widget>}</>;}
