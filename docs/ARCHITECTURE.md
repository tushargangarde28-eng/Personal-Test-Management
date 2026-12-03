# System Architecture & Implementation Plan

## 1. Architecture Overview

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 + React Router v7 + Lucide Icons + Recharts.
- **Backend / BaaS**: Supabase Free Tier (PostgreSQL + Auth + Private Storage + Row Level Security + RPC Functions + Optional Edge Function for student account creation).
- **In-Browser Document Processing**:
  - `pdfjs-dist` extracts embedded text from text-based PDFs first.
  - When a PDF page has minimal/no embedded text (scanned PDF) or the file is an image (`.jpg`, `.jpeg`, `.png`), pages are rendered to an HTMLCanvas and processed via `tesseract.js` entirely in the browser.
  - Heuristic parser segments numbered questions, MCQ options (`A`–`F`), True/False statements, and marks/confidence warnings. Teacher review is mandatory before saving/publishing.
- **In-Browser Reporting**:
  - `jspdf` + `jspdf-autotable` for PDF result sheets, student performance reports, and complete test history reports.
  - `xlsx` (SheetJS) for multi-sheet Excel exports.
- **Hosting**: Vercel Hobby (static SPA with `vercel.json` rewrite) + GitHub.

## 2. Security & Role Architecture

- **No public self-registration**: Login UI exposes Sign In only. Disable "Allow new users to sign up" in Supabase Auth settings (or keep signup gated) and manage student accounts via:
  1. The included `supabase/functions/manage-users` Edge Function (verifies the caller is an authenticated `teacher` before calling `auth.admin.createUser` using server-side `SUPABASE_SERVICE_ROLE_KEY`), OR
  2. Supabase Dashboard -> Authentication -> Users -> Add User / Invite User.
- **Role integrity**: `profiles.role` is controlled via database triggers and RLS. Clients can NEVER update their own `role`. Public signups (if ever triggered) default to `'student'` unless created by `service_role` with `app_metadata.role = 'teacher'` or promoted via `supabase/seed_teacher.sql`.
- **Answer Key Isolation**:
  - `answer_keys` table has RLS restricted strictly to the owning teacher (`tests.teacher_id = auth.uid()`).
  - Students have **zero** direct SELECT policy on `answer_keys`.
  - Objective grading (`mcq`, `true_false`) runs inside `SECURITY DEFINER` PostgreSQL function `submit_exam_attempt()`.
  - Released results & correct answers are returned to students ONLY via `get_student_attempt_review()` when `attempts.result_released = true` and `assignments.allow_result_visibility = true`.
- **Server-authoritative Exam Timer**:
  - `start_exam_attempt()` records `started_at = now()` and `expires_at = least(now() + duration, deadline)`.
  - Client uses `get_server_time()` offset to sync countdown across refreshes/disconnections.
  - `submit_exam_attempt()` enforces deadlines server-side and prevents duplicate submissions.

## 3. Database Schema Summary

1. `profiles` — User profile + role (`teacher` | `student`)
2. `teacher_settings` — Default duration, marks, instructions, theme, timezone (`Asia/Kolkata`)
3. `tests` — Test metadata, status (`draft` | `published` | `archived`), total marks
4. `questions` — Test-scoped question snapshots (`mcq`, `true_false`, `short_answer`), options JSONB, marks, optional `image_path`
5. `answer_keys` — Teacher-only correct answers, expected short answers, marking guidelines, explanations
6. `question_bank` — Reusable standalone questions decoupled from published test snapshots
7. `assignments` — Test assignments to students with availability window, deadline, max attempts, result visibility, status
8. `attempts` — Student exam sessions, server timestamps, auto/manual/obtained marks, percentage, release status
9. `attempt_answers` — Per-question student answers, review flag, auto/manual marks, teacher feedback
10. `evaluation_history` — Immutable audit trail of manual mark/feedback updates
11. `test_files` — Metadata for uploaded PDF/image papers in private `question-papers` bucket
12. `notifications` — In-app notifications for assignments, completions, evaluations, and result releases
13. `audit_logs` — Security & workflow audit trail

## 4. Development Phases Checklist

- [x] Phase 1: Project Setup (Vite, React, TypeScript, Tailwind CSS, folder structure, config)
- [x] Phase 2: Database Migrations, RLS Policies, Secure RPCs, Storage Policies & Auth Context
- [x] Phase 3: Teacher Dashboard, Sidebar/TopNav Layout, Theme & Notification Bell
- [x] Phase 4: Manual Test Creation, Answer Keys, Question Bank & Test Preview
- [x] Phase 5: PDF.js + Tesseract.js OCR Question Paper Upload & Editable Verification Flow
- [x] Phase 6: Test Assignment Module & Student Management
- [x] Phase 7: Student Portal, Server-Synced Timer, Autosave & Exam Submission
- [x] Phase 8: Automatic Evaluation, Manual Short-Answer Grading & Result Release
- [x] Phase 9: Test History, Attempt History & Recharts Performance Analytics
- [x] Phase 10: PDF (jsPDF) & Excel (SheetJS) Reports + Settings
- [x] Phase 11: Automated Tests, Production Build & Setup/Deployment Guides
