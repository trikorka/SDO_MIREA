export type UserRole = "student" | "teacher" | "admin";
export type AttendanceValue = "present" | "absent" | "excused";

export interface CurrentUser {
  id: number;
  username: string;
  full_name: string;
  role_name: UserRole;
  group_id: number | null;
  group_name?: string | null;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

export interface DashboardBlock<T = unknown> {
  block_key: string;
  title: string;
  is_visible: boolean;
  position: number;
  settings: Record<string, unknown>;
  data: T | null;
}

export interface StudentDashboardResponse {
  user: {
    id: number;
    username: string;
    full_name: string;
  };
  blocks: DashboardBlock[];
  updated_at: string;
}

export interface DashboardSetting {
  block_key: string;
  title: string;
  is_visible: boolean;
  position: number;
  settings: Record<string, unknown>;
}

export interface AcademicMeta {
  department?: string | null;
  assessment_type?: string | null;
  academic_year?: string | null;
  semester?: number | null;
  semester_index?: number | null;
  semester_count?: number | null;
}
export interface BrsSegment { key: string; label: string; tone: string; score: number; max_score: number }
export interface BrsSummary { segments: BrsSegment[]; threshold: number | null; score: number; max_score: number }
export interface Attachment { id: number; name: string; size_bytes: number | null; url: string }
export interface LessonMeta { ends_at?: string | null; pair_number?: number | null; lesson_type?: string | null; room?: string | null; teacher_name?: string | null; attendance_status?: AttendanceValue | null }
export interface ScheduleItem extends LessonMeta {
  id: number;
  discipline_id: number;
  discipline_name: string;
  discipline_url?: string;
  group_id: number;
  group_name?: string;
  starts_at: string;
  topic: string;
}

export interface Task extends AcademicMeta {
  upload_max_bytes?:number;
  upload_max_files?:number;
  upload_extensions?:string[];
  assignment_title?: string | null;
  work_type?: string | null;
  passing_score?: number | null;
  category?: string;
  examples?: {title:string; url:string}[];
  format?: string;
  id: number;
  discipline_id: number;
  discipline_name: string;
  title: string;
  description: string;
  deadline: string;
  max_score: number;
  display_order: number;
  submission_status: string | null;
  submission_id: number | null;
}

export interface StudentDiscipline extends AcademicMeta {
  brs?: BrsSummary;
  id: number;
  name: string;
  description: string | null;
  score_total: number;
  score_max: number;
  attendance_percent: number;
  attendance_present?: number;
  attendance_total?: number;
  tasks_count?: number;
  materials_count?: number;
}

export interface Grade {
  id: number;
  task_title: string;
  score: number;
  max_score?: number;
  comment: string | null;
  graded_at: string;
}

export interface AttendanceSummary {
  total_lessons: number;
  present: number;
  excused?: number;
  absent: number;
  percent: number;
}

export interface AttendanceHistoryItem {
  lesson_topic: string;
  starts_at: string;
  status: AttendanceValue;
}

export interface StudyMaterial {
  category?: string | null;
  id: number;
  discipline_id: number;
  discipline_name: string;
  title: string;
  description: string | null;
  file_name: string | null;
  file_url: string | null;
  external_url: string | null;
  uploaded_by_name: string;
  created_at: string;
}

export interface AcademicEvent {
  ends_at?: string | null;
  id: number;
  title: string;
  description: string | null;
  event_type: "general" | "exam" | "retake" | "consultation" | "deadline" | "olympiad";
  starts_at: string;
  location: string | null;
  discipline_id?: number | null;
  discipline_name?: string | null;
  group_id?: number | null;
  group_name?: string | null;
  created_at?: string;
}

export interface NotificationItem {
  kind?:string;
  id: number;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface NotificationsResponse {
  unread_count: number;
  items: NotificationItem[];
}

export interface SubmissionAttempt {
  id: number;
  attempt_number: number;
  text_answer: string | null;
  file_name: string | null;
  file_url: string | null;
  submitted_at: string;
}

export interface SubmissionComment {
  id: number;
  submission_id: number;
  author_id: number;
  author_name: string;
  author_role: UserRole;
  content: string;
  created_at: string;
}

export interface StudentAttendanceMatrix {
  group_name: string | null;
  lessons: Array<LessonMeta & {
    id: number;
    starts_at: string;
    topic: string;
  }>;
  students: Array<{
    student_id: number;
    full_name: string;
    is_current_user: boolean;
    marks: Record<string, AttendanceValue | null>;
    present_count: number;
    total_count: number;
    percent: number;
  }>;
}

export interface StudentDisciplineSummary {
  brs?: BrsSummary;
  discipline: AcademicMeta & {
    id: number;
    name: string;
    description: string | null;
  };
  group_name?: string | null;
  score_total: number;
  score_max: number;
  grades: Grade[];
  tasks: Array<{
    category?: string;
    id: number;
    title: string;
    description: string;
    deadline: string;
    max_score: number;
    submission_id: number | null;
    submission_status: string | null;
    submission_file_name: string | null;
    attempt_number?: number;
    score?: number | null;
    grade_comment?: string | null;
    graded_at?: string | null;
  }>;
  attendance: AttendanceSummary;
  attendance_history: AttendanceHistoryItem[];
  teachers?: Array<{
    id: number;
    full_name: string;
    username: string;
  }>;
  participants?: Array<{
    id: number;
    full_name: string;
    username: string;
    is_current_user: boolean;
  }>;
  attendance_matrix?: StudentAttendanceMatrix;
  materials: StudyMaterial[];
}

export interface StudentSubmission {
  attachments?: Attachment[];
  id: number;
  task_id: number;
  file_name: string | null;
  text_answer?: string | null;
  attempt_number?: number;
  submitted_at: string;
  review_status: string;
  file_url: string | null;
  score?: number | null;
  max_score?: number;
  grade_comment?: string | null;
  comments_count?: number;
}

export interface StudentRetakeItem {
  task_id: number;
  task_title: string;
  discipline_id: number;
  discipline_name: string;
  deadline: string;
  max_score: number;
  score: number | null;
  submission_id: number | null;
  submission_status: string | null;
  reason: "revision_requested" | "low_score" | "overdue";
  comment: string | null;
}

export interface StudentRetakesResponse {
  items: StudentRetakeItem[];
  events: Array<{
    id: number;
    title: string;
    description: string | null;
    discipline_name: string | null;
    starts_at: string;
    location: string | null;
  }>;
}

export interface SubmissionCard extends AcademicMeta {
  attachments?: Attachment[];
  examples?: {title:string; url:string}[];
  format?: string;
  id: number;
  task_id: number;
  task_title: string;
  task_description?: string;
  deadline?: string;
  max_score?: number;
  discipline_id: number;
  discipline_name: string;
  group_id: number | null;
  group_name: string;
  student_id: number;
  student_name: string;
  file_name: string | null;
  file_url: string | null;
  text_answer?: string | null;
  attempt_number?: number;
  submitted_at: string;
  review_status: string;
  score?: number | null;
  grade_comment?: string | null;
  attempts?: SubmissionAttempt[];
  comments?: SubmissionComment[];
}

export interface TeacherDisciplineAssignment extends AcademicMeta {
  student_count?:number;
  discipline_id: number;
  discipline_name: string;
  discipline_description?: string | null;
  group_id: number;
  group_name: string;
}

export interface TeacherDisciplineDetail {
  discipline: AcademicMeta & {
    id: number;
    name: string;
    description: string | null;
  };
  groups: Array<{
    id: number;
    name: string;
    student_count?: number;
    avg_score?: number;
    attendance_percent?: number;
    below_threshold_count?: number;
    pending_count?: number;
  }>;
  tasks: Array<{
    category?: string;
    id: number;
    title: string;
    description: string;
    deadline: string;
    max_score: number;
    pending_count?: number;
    reviewed_count?: number;
  }>;
  submission_counts: {
    submitted: number;
    in_review: number;
    reviewed: number;
    revision_requested: number;
    total: number;
  };
  attendance_percent: number;
  student_count?: number;
  avg_score?: number;
  materials: StudyMaterial[];
}

export interface TeacherMatrixGradeCell {
  submission_id: number | null;
  score: number | null;
  max_score: number;
  review_status: string | null;
  file_name: string | null;
  file_url: string | null;
  submitted_at: string | null;
}

export interface TeacherMatrixStudentRow {
  brs?: BrsSummary;
  student_id: number;
  full_name: string;
  username: string;
  group_id: number;
  group_name: string;
  grades_by_task: Record<string, TeacherMatrixGradeCell>;
  attendance_by_lesson: Record<string, AttendanceValue | null>;
  tk_score: number;
  tk_max: number;
  attendance_score: number;
  total_score: number;
  attendance_present: number;
  attendance_marked: number;
  attendance_total: number;
  attendance_percent: number;
  reviewed_count: number;
  pending_count: number;
  not_submitted_count: number;
  tasks_total: number;
}

export interface TeacherDisciplineMatrix {
  discipline_id: number;
  groups: Array<{ id: number; name: string }>;
  selected_group_id: number | null;
  tasks: Array<{
    category?: string;
    id: number;
    title: string;
    max_score: number;
    deadline: string;
  }>;
  lessons: Array<LessonMeta & {
    id: number;
    starts_at: string;
    topic: string;
  }>;
  students: TeacherMatrixStudentRow[];
}

export interface TeacherDashboardResponse {
  disciplines: TeacherDisciplineAssignment[];
  filters: {
    discipline_id: number | null;
    group_id: number | null;
    review_status: string | null;
  };
  counts: {
    submitted: number;
    in_review: number;
    reviewed: number;
    revision_requested: number;
    total: number;
  };
  submissions: SubmissionCard[];
  upcoming_lessons: Array<LessonMeta & {
    id: number;
    discipline_id?: number;
    discipline_name: string;
    group_id?: number;
    group_name: string;
    starts_at: string;
    topic: string;
  }>;
  notifications?: NotificationItem[];
  unread_notifications_count?: number;
}

export interface AttendanceOptions {
  groups: Array<{ id: number; name: string }>;
  lessons: Array<LessonMeta & {
    id: number;
    discipline_id?: number;
    discipline_name: string;
    group_id?: number;
    group_name: string;
    starts_at: string;
    topic: string;
  }>;
}

export interface LessonAttendance {
  lesson_id: number;
  group_id: number;
  discipline_id: number;
  students: Array<{
    student_id: number;
    full_name: string;
    status: AttendanceValue | null;
  }>;
}

export interface GroupJournal {
  group_id: number;
  discipline_ids: number[];
  students: Array<{
    student_id: number;
    student_name: string;
    submissions: Array<{
      id: number;
      task_id: number;
      file_name: string | null;
      file_url: string | null;
      review_status: string;
      submitted_at: string;
    }>;
    grades: Array<{
      id: number;
      task_title: string;
      score: number;
      comment: string | null;
      graded_at: string;
    }>;
    attendance: AttendanceHistoryItem[];
  }>;
}

export interface Group {
  id: number;
  name: string;
}

export interface Discipline {
  id: number;
  name: string;
  description: string | null;
  teacher_id: number | null;
}

export interface GroupDiscipline {
  id: number;
  group_id: number;
  discipline_id: number;
  teacher_id: number | null;
}

export interface UserRecord {
  id: number;
  username: string;
  full_name: string;
  role_id: number;
  role_name?: UserRole;
  group_id: number | null;
}

export interface Invitation {
  id: number;
  username: string;
  full_name: string;
  role_name: "student" | "teacher";
  group_id: number | null;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
}

export interface InvitationCreated {
  id: number;
  username: string;
  full_name: string;
  role_name: "student" | "teacher";
  group_id: number | null;
  invitation_token: string;
  expires_at: string;
}

export interface SearchResults {
  query: string;
  disciplines: Array<{ id: number; name: string; description: string | null }>;
  tasks: Array<{ id: number; discipline_id: number; discipline_name: string; title: string; deadline: string }>;
  materials: Array<{ id: number; discipline_id: number; discipline_name: string; title: string; file_name: string | null; external_url: string | null }>;
  events: Array<{ id: number; title: string; event_type: string; starts_at: string; location: string | null }>;
  submissions: Array<{ id: number; task_title: string; discipline_name: string; student_name: string; group_name: string | null; review_status: string }>;
}

export type ReviewStatus =
  | "submitted"
  | "in_review"
  | "reviewed"
  | "revision_requested";
