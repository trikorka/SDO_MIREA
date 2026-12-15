import { Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { RequireAuth, RequireRole, homeForRole } from "../auth/RequireAuth";
import { useAuth } from "../auth/AuthContext";
import { AppLayout } from "../components/layout/AppLayout";
import { LoginPage } from "../pages/AuthPages";
import { ProfilePage } from "../pages/ProfilePage";
import {
  StudentDashboardPage,
  StudentDisciplinesPage,
  StudentDisciplinePage,
  StudentTasksPage,
  StudentTaskPage,
  StudentSchedulePage,
  StudentAttendancePage,
} from "../pages/student/StudentPages";
import {
  TeacherDashboardPage,
  TeacherDisciplinesPage,
  TeacherDisciplinePage,
  TeacherSubmissionsPage,
  TeacherSubmissionPage,
  TeacherAttendancePage,
  TeacherSchedulePage,
} from "../pages/teacher/TeacherPages";

function SupportPage({title}:{title?:string}){const {section}=useParams();const titles:Record<string,string>={academic:"Учебный отдел",feedback:"Обратная связь",help:"Помощь",settings:"Настройки","dashboard-teacher":"Настройка главной",qr:"QR-код"};return <><div className="page-heading"><h1>{title??titles[section??""]??"Поддержка"}</h1></div><div className="state-box">Раздел недоступен в демонстрационной версии.</div></>;}
function IndexRedirect() {
  const { user, ready } = useAuth();
  if (!ready) return <div className="screen-loader">Загружаем СДО…</div>;
  return <Navigate to={user ? homeForRole(user.role_name) : "/login"} replace />;
}

export function App() {
  const { pathname, search } = useLocation();
  return (
    <Routes>
      <Route path="/" element={<IndexRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/invite" element={<Navigate to="/login" replace />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route path="/support/:section" element={<SupportPage/>}/>
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/student/check-in" element={<RequireRole roles={["student"]}><SupportPage title="Сканер кода"/></RequireRole>}/>
          <Route path="/student" element={<RequireRole roles={["student"]}><StudentDashboardPage /></RequireRole>} />
          <Route path="/student/disciplines" element={<RequireRole roles={["student"]}><StudentDisciplinesPage /></RequireRole>} />
          <Route path="/student/all-disciplines" element={<RequireRole roles={["student"]}><Navigate to="/student/disciplines" replace /></RequireRole>} />
          <Route path="/student/disciplines/:disciplineId" element={<RequireRole roles={["student"]}><StudentDisciplinePage key={pathname} /></RequireRole>} />
          <Route path="/student/work" element={<RequireRole roles={["student"]}><StudentTasksPage /></RequireRole>} />
          <Route path="/student/work/:taskId" element={<RequireRole roles={["student"]}><StudentTaskPage key={pathname} /></RequireRole>} />
          <Route path="/student/retakes" element={<RequireRole roles={["student"]}><SupportPage title="Пересдачи"/></RequireRole>} />
          <Route path="/student/schedule" element={<RequireRole roles={["student"]}><StudentSchedulePage /></RequireRole>} />
          <Route path="/student/submissions" element={<RequireRole roles={["student"]}><SupportPage title="Отправленные работы"/></RequireRole>} />
          <Route path="/student/attendance" element={<RequireRole roles={["student"]}><StudentAttendancePage /></RequireRole>} />
          <Route path="/student/settings" element={<Navigate to="/support/settings" replace />} />
          <Route path="/teacher" element={<RequireRole roles={["teacher"]}><TeacherDashboardPage /></RequireRole>} />
          <Route path="/teacher/disciplines" element={<RequireRole roles={["teacher"]}><TeacherDisciplinesPage /></RequireRole>} />
          <Route path="/teacher/disciplines/:disciplineId" element={<RequireRole roles={["teacher"]}><TeacherDisciplinePage key={pathname} /></RequireRole>} />
          <Route path="/teacher/submissions" element={<RequireRole roles={["teacher"]}><TeacherSubmissionsPage key={pathname + search} /></RequireRole>} />
          <Route path="/teacher/submissions/:submissionId" element={<RequireRole roles={["teacher"]}><TeacherSubmissionPage key={pathname} /></RequireRole>} />
          <Route path="/teacher/attendance" element={<RequireRole roles={["teacher"]}><TeacherAttendancePage key={pathname + search} /></RequireRole>} />
          <Route path="/teacher/schedule" element={<RequireRole roles={["teacher"]}><TeacherSchedulePage /></RequireRole>} />
          <Route path="/teacher/journal" element={<RequireRole roles={["teacher"]}><SupportPage title="Журнал оценок"/></RequireRole>} />
          <Route path="/admin" element={<RequireRole roles={["admin"]}><SupportPage title="Управление"/></RequireRole>} />
          <Route path="*" element={<IndexRedirect />} />
        </Route>
      </Route>
    </Routes>
  );
}
