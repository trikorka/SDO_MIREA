import { Navigate, Route, Routes } from "react-router-dom";
import { RequireAuth, RequireRole, homeForRole } from "../auth/RequireAuth";
import { useAuth } from "../auth/AuthContext";
import { AppLayout } from "../components/layout/AppLayout";
import { LoginPage, InvitationPage } from "../pages/AuthPages";
import { ProfilePage } from "../pages/ProfilePage";
import {
  StudentDashboardPage,
  StudentDisciplinesPage,
  StudentDisciplinePage,
  StudentTasksPage,
  StudentTaskPage,
  StudentSchedulePage,
  StudentSubmissionsPage,
  StudentAttendancePage,
  StudentRetakesPage,
  StudentSettingsPage,
} from "../pages/student/StudentPages";
import {
  TeacherDashboardPage,
  TeacherDisciplinesPage,
  TeacherDisciplinePage,
  TeacherSubmissionsPage,
  TeacherSubmissionPage,
  TeacherAttendancePage,
  TeacherJournalPage,
  TeacherSchedulePage,
} from "../pages/teacher/TeacherPages";
import { AdminPage } from "../pages/admin/AdminPage";

function IndexRedirect() {
  const { user, ready } = useAuth();
  if (!ready) return <div className="screen-loader">Загружаем СДО…</div>;
  return <Navigate to={user ? homeForRole(user.role_name) : "/login"} replace />;
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<IndexRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/invite" element={<InvitationPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/student" element={<RequireRole roles={["student"]}><StudentDashboardPage /></RequireRole>} />
          <Route path="/student/disciplines" element={<RequireRole roles={["student"]}><StudentDisciplinesPage /></RequireRole>} />
          <Route path="/student/disciplines/:disciplineId" element={<RequireRole roles={["student"]}><StudentDisciplinePage /></RequireRole>} />
          <Route path="/student/work" element={<RequireRole roles={["student"]}><StudentTasksPage /></RequireRole>} />
          <Route path="/student/work/:taskId" element={<RequireRole roles={["student"]}><StudentTaskPage /></RequireRole>} />
          <Route path="/student/retakes" element={<RequireRole roles={["student"]}><StudentRetakesPage /></RequireRole>} />
          <Route path="/student/schedule" element={<RequireRole roles={["student"]}><StudentSchedulePage /></RequireRole>} />
          <Route path="/student/submissions" element={<RequireRole roles={["student"]}><StudentSubmissionsPage /></RequireRole>} />
          <Route path="/student/attendance" element={<RequireRole roles={["student"]}><StudentAttendancePage /></RequireRole>} />
          <Route path="/student/settings" element={<RequireRole roles={["student"]}><StudentSettingsPage /></RequireRole>} />
          <Route path="/teacher" element={<RequireRole roles={["teacher"]}><TeacherDashboardPage /></RequireRole>} />
          <Route path="/teacher/disciplines" element={<RequireRole roles={["teacher"]}><TeacherDisciplinesPage /></RequireRole>} />
          <Route path="/teacher/disciplines/:disciplineId" element={<RequireRole roles={["teacher"]}><TeacherDisciplinePage /></RequireRole>} />
          <Route path="/teacher/submissions" element={<RequireRole roles={["teacher"]}><TeacherSubmissionsPage /></RequireRole>} />
          <Route path="/teacher/submissions/:submissionId" element={<RequireRole roles={["teacher"]}><TeacherSubmissionPage /></RequireRole>} />
          <Route path="/teacher/attendance" element={<RequireRole roles={["teacher"]}><TeacherAttendancePage /></RequireRole>} />
          <Route path="/teacher/schedule" element={<RequireRole roles={["teacher"]}><TeacherSchedulePage /></RequireRole>} />
          <Route path="/teacher/journal" element={<RequireRole roles={["teacher"]}><TeacherJournalPage /></RequireRole>} />
          <Route path="/admin" element={<RequireRole roles={["admin"]}><AdminPage /></RequireRole>} />
          <Route path="*" element={<IndexRedirect />} />
        </Route>
      </Route>
    </Routes>
  );
}
