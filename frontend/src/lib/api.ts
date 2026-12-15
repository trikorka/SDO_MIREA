import type {
  AcademicEvent,
  AttendanceOptions,
  AttendanceValue,
  CurrentUser,
  DashboardSetting,
  Discipline,
  Group,
  GroupDiscipline,
  GroupJournal,
  Invitation,
  InvitationCreated,
  LessonAttendance,
  NotificationsResponse,
  ScheduleItem,
  SearchResults,
  StudentDashboardResponse,
  StudentDiscipline,
  StudentDisciplineSummary,
  StudentRetakesResponse,
  StudentSubmission,
  StudyMaterial,
  SubmissionAttempt,
  SubmissionCard,
  SubmissionComment,
  Task,
  TeacherDashboardResponse,
  TeacherDisciplineAssignment,
  TeacherDisciplineDetail,
  TeacherDisciplineMatrix,
  TokenResponse,
  UserRecord,
} from "./types";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/$/, "");
const TOKEN_KEY = "sdo_access_token";

export const authToken = {
  get: () => sessionStorage.getItem(TOKEN_KEY),
  set: (token: string) => sessionStorage.setItem(TOKEN_KEY, token),
  clear: () => sessionStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(message: string, status: number, detail?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  options: { anonymous?: boolean } = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  const token = authToken.get();

  if (!headers.has("Accept")) headers.set("Accept", "application/json");
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (!options.anonymous && token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path.startsWith("/") ? path : `/${path}`}`, {
      ...init,
      headers,
    });
  } catch {
    throw new ApiError(
      "Не удалось связаться с сервером. Проверьте, запущен ли backend на порту 8000.",
      0,
    );
  }

  if (response.status === 204) return undefined as T;

  const raw = await response.text();
  let payload: unknown = null;
  if (raw) {
    try {
      payload = JSON.parse(raw);
    } catch {
      payload = raw;
    }
  }

  if (!response.ok) {
    const detail =
      typeof payload === "object" && payload !== null && "detail" in payload
        ? (payload as { detail: unknown }).detail
        : payload;
    const message = Array.isArray(detail)
      ? detail.map((item) => (typeof item === "object" && item && "msg" in item ? String(item.msg) : String(item))).join("; ")
      : typeof detail === "string"
        ? detail
        : `Ошибка запроса (${response.status})`;
    throw new ApiError(message, response.status, detail);
  }

  return payload as T;
}

function queryString(params: Record<string, string | number | boolean | undefined | null>) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  });
  const result = search.toString();
  return result ? `?${result}` : "";
}

export const api = {
  auth: {
    login: (username: string, password: string) =>
      request<TokenResponse>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      }, { anonymous: true }),
    me: () => request<CurrentUser>("/auth/me"),
    logout: () => request<void>("/auth/logout", { method: "POST" }),
    acceptInvitation: (token: string, password: string) =>
      request<CurrentUser>("/auth/accept-invitation", {
        method: "POST",
        body: JSON.stringify({ token, password }),
      }, { anonymous: true }),
  },

  notifications: {
    list: (unreadOnly = false) =>
      request<NotificationsResponse>(`/notifications/${queryString({ unread_only: unreadOnly || undefined })}`),
    markRead: (id: number) =>
      request<{ id: number; is_read: boolean }>(`/notifications/${id}/read`, { method: "POST" }),
    markAllRead: () =>
      request<{ marked_count: number }>("/notifications/read-all", { method: "POST" }),
  },

  search: (q: string) => request<SearchResults>(`/search/${queryString({ q })}`),

  events: {
    list: (params: { event_type?: string; upcoming_only?: boolean } = {}) =>
      request<AcademicEvent[]>(`/events/${queryString(params)}`),
    create: (data: {
      title: string;
      description?: string | null;
      event_type: AcademicEvent["event_type"];
      starts_at: string;
      ends_at?: string | null;
      location?: string | null;
      discipline_id?: number | null;
      group_id?: number | null;
    }) => request<AcademicEvent>("/events/", { method: "POST", body: JSON.stringify(data) }),
    delete: (id: number) => request<void>(`/events/${id}`, { method: "DELETE" }),
  },

  materials: {
    list: (disciplineId?: number) =>
      request<StudyMaterial[]>(`/materials/${queryString({ discipline_id: disciplineId })}`),
    create: (data: {
      discipline_id: number;
      title: string;
      description?: string;
      external_url?: string;
      file?: File | null;
    }) => {
      const body = new FormData();
      body.append("discipline_id", String(data.discipline_id));
      body.append("title", data.title);
      if (data.description) body.append("description", data.description);
      if (data.external_url) body.append("external_url", data.external_url);
      if (data.file) body.append("file", data.file);
      return request<StudyMaterial>("/materials/", { method: "POST", body });
    },
    delete: (id: number) => request<void>(`/materials/${id}`, { method: "DELETE" }),
  },

  submissions: {
    attempts: (submissionId: number) =>
      request<SubmissionAttempt[]>(`/submissions/${submissionId}/attempts`),
    comments: (submissionId: number) =>
      request<SubmissionComment[]>(`/submissions/${submissionId}/comments`),
    addComment: (submissionId: number, content: string) =>
      request<SubmissionComment>(`/submissions/${submissionId}/comments`, {
        method: "POST",
        body: JSON.stringify({ content }),
      }),
  },

  student: {
    dashboard: () => request<StudentDashboardResponse>("/dashboard/student"),
    settings: () => request<DashboardSetting[]>("/dashboard/settings"),
    updateSettings: (blocks: DashboardSetting[]) =>
      request<DashboardSetting[]>("/dashboard/settings", {
        method: "PUT",
        body: JSON.stringify({ blocks }),
      }),
    disciplines: () => request<StudentDiscipline[]>("/student/disciplines"),
    discipline: (id: number) => request<StudentDisciplineSummary>(`/student/disciplines/${id}`),
    retakes: () => request<StudentRetakesResponse>("/student/retakes"),
    tasks: (disciplineId?: number) =>
      request<Task[]>(`/tasks/${queryString({ discipline_id: disciplineId })}`),
    task: (id: number) => request<Task>(`/tasks/${id}`),
    submitTask: (id: number, payload: { files?: File[]; file?: File | null; textAnswer?: string }) => {
      const body = new FormData();
      if (payload.file) body.append("file", payload.file);
      for (const file of payload.files ?? []) body.append("files", file);
      if (payload.textAnswer && payload.textAnswer.trim()) {
        body.append("text_answer", payload.textAnswer.trim());
      }
      return request<{ id: number; message: string; review_status: string; attempt_number: number }>(
        `/tasks/${id}/submissions`,
        { method: "POST", body },
      );
    },
    submissions: () => request<StudentSubmission[]>("/submissions/mine"),
  },

  schedule: (params: { date_from?: string; date_to?: string } = {}) =>
    request<ScheduleItem[]>(`/schedule/${queryString(params)}`),

  qr: {issue: (lessonId:number)=>request<{image:string;expires_in:number;url:string}>(`/attendance/qr/lessons/${lessonId}`,{method:"POST",body:JSON.stringify({origin:location.origin})}),redeem:(token:string)=>request<{lesson_id:number;status:string;already_marked:boolean}>("/attendance/qr/redeem",{method:"POST",body:JSON.stringify({token})})},
  teacher: {
    settings: () => request<DashboardSetting[]>("/dashboard/teacher/settings"),
    updateSettings: (blocks: DashboardSetting[]) => request<DashboardSetting[]>("/dashboard/teacher/settings", {method:"PUT",body:JSON.stringify({blocks})}),
    disciplines: () => request<TeacherDisciplineAssignment[]>("/teacher/disciplines"),
    discipline: (id: number) => request<TeacherDisciplineDetail>(`/teacher/disciplines/${id}`),
    disciplineMatrix: (id: number, groupId?: number) =>
      request<TeacherDisciplineMatrix>(`/teacher/disciplines/${id}/matrix${queryString({ group_id: groupId })}`),
    dashboard: (params: { discipline_id?: number; group_id?: number; review_status?: string } = {}) =>
      request<TeacherDashboardResponse>(`/teacher/dashboard${queryString(params)}`),
    submissions: (params: { discipline_id?: number; group_id?: number; review_status?: string } = {}) =>
      request<SubmissionCard[]>(`/teacher/submissions${queryString(params)}`),
    submission: (id: number) => request<SubmissionCard>(`/teacher/submissions/${id}`),
    reviewSubmission: (
      id: number,
      payload: { review_status: "in_review" | "reviewed" | "revision_requested"; score?: number | null; comment?: string | null },
    ) =>
      request<SubmissionCard>(`/teacher/submissions/${id}/review`, {
        method: "PUT",
        body: JSON.stringify(payload),
      }),
    attendanceOptions: () => request<AttendanceOptions>("/teacher/attendance/options"),
    lessonAttendance: (lessonId: number) =>
      request<LessonAttendance>(`/teacher/lessons/${lessonId}/attendance`),
    saveAttendance: (lessonId: number, records: Array<{ student_id: number; status: AttendanceValue }>) =>
      request<{ lesson_id: number; saved_count: number }>(`/teacher/lessons/${lessonId}/attendance`, {
        method: "PUT",
        body: JSON.stringify({ records }),
      }),
    patchAttendance: (lessonId: number, records: Array<{ student_id: number; status: AttendanceValue }>) =>
      request<{ lesson_id: number; saved_count: number }>(`/teacher/lessons/${lessonId}/attendance`, {method:"PATCH", body:JSON.stringify({records})}),
    groupJournal: (groupId: number, disciplineId?: number) =>
      request<GroupJournal>(`/teacher/groups/${groupId}/journal${queryString({ discipline_id: disciplineId })}`),
  },

  admin: {
    invitations: () => request<Invitation[]>("/admin/invitations"),
    createInvitation: (data: { username: string; full_name: string; role: "student" | "teacher"; group_id?: number }) =>
      request<InvitationCreated>("/admin/invitations", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    revokeInvitation: (id: number) => request<void>(`/admin/invitations/${id}`, { method: "DELETE" }),
    createUser: (data: { username: string; full_name: string; password: string; role: "student" | "teacher"; group_id?: number }) =>
      request<UserRecord>("/admin/users", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    groups: () => request<Group[]>("/groups/"),
    createGroup: (name: string) => request<Group>("/groups/", { method: "POST", body: JSON.stringify({ name }) }),
    disciplines: () => request<Discipline[]>("/disciplines/"),
    createDiscipline: (data: { name: string; description?: string | null; teacher_id?: number | null }) =>
      request<Discipline>("/disciplines/", { method: "POST", body: JSON.stringify(data) }),
    teachers: () => request<UserRecord[]>("/users/teachers"),
    groupDisciplines: () => request<GroupDiscipline[]>("/group-disciplines/"),
    createAssignment: (data: { group_id: number; discipline_id: number; teacher_id?: number | null }) =>
      request<GroupDiscipline>("/group-disciplines/", { method: "POST", body: JSON.stringify(data) }),
    updateAssignment: (id: number, teacher_id: number | null) =>
      request<GroupDiscipline>(`/group-disciplines/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ teacher_id }),
      }),
    deleteAssignment: (id: number) => request<void>(`/group-disciplines/${id}`, { method: "DELETE" }),
  },
};

export async function downloadProtectedFile(path: string, suggestedName?: string) {
  const headers = new Headers();
  const token = authToken.get();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${API_BASE}${path.startsWith("/") ? path : `/${path}`}`, { headers });
  if (!response.ok) {
    const raw = await response.text();
    throw new ApiError(raw || "Не удалось скачать файл", response.status);
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = suggestedName || "file";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
