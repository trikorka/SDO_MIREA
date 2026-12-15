# SDO backend: MVP API

This package extends the existing FastAPI backend. It does not contain a frontend; the endpoints below are intended for the student and teacher screens.

## Apply the update

1. Back up the current `backend` folder and `sdo_test.db`.
2. Extract this archive into the existing `backend` folder, preserving the folder structure and allowing source files to be replaced.
3. Keep the existing local `.env` file. Do not copy secrets into `.env.example` or commit `.env` to Git.
4. Install dependencies: `python -m pip install -r requirements.txt`.
5. Add `UPLOAD_DIR=storage/uploads` and `MAX_UPLOAD_SIZE_MB=10` to the local `.env` if they are not already present.
6. Apply the new database migration: `python -m alembic upgrade head`.
7. For a fresh demo database, run `python -m app.seed.seed`. If no `SEED_TEACHER_PASSWORD` or `SEED_STUDENT_PASSWORD` is configured in the local `.env`, the seeder generates random passwords for newly created demo accounts and prints them once. Save those values locally. Existing seeded users keep their current password hashes.
8. Create the first administrator only if one does not already exist: `python -m app.auth.create_admin`.
9. Run the complete test suite only after the whole update is installed: `python -m pytest -v`.

## Authentication

- `POST /auth/login` — obtain a bearer access token.
- `GET /auth/me` — current account.
- `POST /auth/logout` — invalidate all current access tokens for this account by incrementing `token_version`.
- `POST /auth/accept-invitation` — create a student or teacher account using a one-time invitation.
- `POST /admin/invitations` — create an invitation (admin only).

Logout revokes all access tokens issued to this user, not just the token used for the request. The client should also delete its locally stored token.

## Student endpoints

- `GET /dashboard/student` — dashboard blocks and current data.
- `GET /dashboard/settings` — personal block layout.
- `PUT /dashboard/settings` — save block visibility, order and per-block JSON settings. Omitted blocks are hidden, not deleted.
- `GET /tasks/` — tasks assigned to the student's group.
- `GET /tasks/{task_id}` — task detail, subject to group access.
- `POST /tasks/{task_id}/submissions` — multipart upload using form field `file`.
- `GET /submissions/mine` — own submissions.
- `GET /submissions/{submission_id}/file` — own file download.
- `GET /schedule/` — schedule for the student's group.
- `GET /student/disciplines` — subject list and summaries.
- `GET /student/disciplines/{discipline_id}` — scores, tasks, personal attendance summary and read-only group attendance matrix, scoped to the student’s own group and accessible discipline.

Accepted upload extensions are TXT, PDF, DOC, DOCX, PY, ZIP and XLSX. The default maximum size is 10 MB. The backend validates extension, size and basic file signature/encoding. Duplicate submissions for the same task return HTTP 409 and do not replace the first file.

## Teacher endpoints

- `GET /teacher/disciplines` — only assigned disciplines and groups.
- `GET /teacher/dashboard` — upcoming lessons, queue cards and counts. Optional filters: `discipline_id`, `group_id`, `review_status`. Omitting filters resets the view to the full teacher-visible queue.
- `GET /teacher/submissions` — teacher-visible queue.
- `GET /teacher/submissions/{submission_id}` — one submission, only when assigned to its group and discipline.
- `GET /submissions/{submission_id}/file` — the same object-level permission check applies to direct file links.
- `GET /teacher/attendance/options` — groups and lessons available to the teacher.
- `GET /teacher/lessons/{lesson_id}/attendance` — roster and saved marks for a lesson.
- `PUT /teacher/lessons/{lesson_id}/attendance` — save marks for every student in that lesson's group.
- `GET /teacher/groups/{group_id}/journal` — submissions, existing grades and attendance for a group the teacher owns. Optional `discipline_id` narrows the journal.

Attendance is saved with an upsert against the unique `(lesson_id, student_id)` key. Re-saving a mark updates the existing row rather than creating a duplicate. Student attendance summaries are calculated from saved rows when read, so they reflect new marks after refresh or a new login.

## Administrator endpoints

The existing `/admin` invitation endpoints and CRUD routes for groups, disciplines, group-discipline assignments and tasks remain administrator-only. Students and teachers can only read the groups/disciplines assigned to them.

## Access-control rules

The backend checks both the user's role and the relevant object relationship. For teachers, ownership is based on `GroupDiscipline.teacher_id`, with `Discipline.teacher_id` as a fallback for older records. Students are restricted to their own group, their own submissions and their own dashboard settings. Uploaded files are not mounted as a public static directory; downloads go through an authenticated endpoint.

## Final acceptance sequence

After installation, run the complete test suite and then verify the five user stories through Swagger or the frontend. The frontend is not included in this archive, so this package completes backend API support, not the visual screens or browser navigation flows.
