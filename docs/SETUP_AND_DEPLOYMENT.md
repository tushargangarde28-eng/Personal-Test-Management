# TestForge — Setup, Supabase, GitHub & Vercel Deployment Guide

## 1. Local Setup Instructions

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
   Fill in your Supabase project values (safe public client values only):
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_PUBLIC_KEY
   ```
   > **Never** add `SUPABASE_SERVICE_ROLE_KEY` to `.env` or any `VITE_` variable.
3. **Run development server**:
   ```bash
   npm run dev
   ```
4. **Run automated tests & build check**:
   ```bash
   npm test
   npm run lint
   npm run build
   ```

---

## 2. Supabase Free-Tier Configuration

1. Create a free project at [supabase.com](https://supabase.com).
2. **Run SQL Migrations in exact order** via **Supabase Dashboard -> SQL Editor**:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_rls_policies.sql`
   - `supabase/migrations/003_secure_functions.sql`
   - `supabase/migrations/004_storage_policies.sql`
   - `supabase/migrations/005_grants.sql`
3. **Disable Public Registration**:
   - Go to **Authentication -> Sign In / Providers -> Email**.
   - Disable **Allow new users to sign up** (or disable public signups under Authentication -> Settings) so unauthorized visitors cannot self-register.
4. **Create the Initial Teacher/Admin Account (Securely, No Hardcoded Passwords)**:
   - Go to **Authentication -> Users -> Add user -> Create new user**.
   - Enter your Teacher email and a strong password, check **Auto Confirm User**, and click **Create user**.
   - Open `supabase/seed_teacher.sql`, replace `'teacher@example.com'` with your Teacher email, and run it in the **SQL Editor**.
   - This sets `app_metadata.role = 'teacher'` and creates your `profiles` + `teacher_settings` rows.
5. **Student Account Creation Options**:
   - **Option A (In-App via Teacher Portal — Recommended)**: Deploy the included Supabase Edge Function:
     ```bash
     supabase login
     supabase link --project-ref YOUR_PROJECT_ID
     supabase functions deploy manage-users
     ```
     Once deployed, you can create and deactivate student accounts directly from **Teacher -> Student Management**.
   - **Option B (No CLI / Dashboard Only)**: Go to **Authentication -> Users -> Add user** in Supabase Dashboard, enter the student's email + password, and check **Auto Confirm User**. The `handle_new_user()` trigger automatically creates their `student` profile.
6. **Verify Live RLS Security Policies**:
   - Run `supabase/tests/rls_live_test.sql` in Supabase SQL Editor. It executes inside a `BEGIN ... ROLLBACK` transaction and verifies that students cannot read `answer_keys`, escalate roles, or view another student's records.

---

## 3. GitHub Upload Instructions

```bash
git init
git add .
git commit -m "Initial commit: TestForge Online Test Management System"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/personal-online-test-management-system.git
git push -u origin main
```
Verify `.env` is ignored (`git status` should NOT list `.env`).

---

## 4. Vercel Hobby Deployment Instructions

1. Log in to [vercel.com](https://vercel.com) with GitHub and click **Add New -> Project**.
2. Import your repository.
3. Framework Preset: **Vite** (Build Command: `npm run build`, Output Directory: `dist`).
4. Add **Environment Variables**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
5. Click **Deploy**. `vercel.json` is already included to rewrite SPA routes cleanly to `/index.html`.
6. In **Supabase Dashboard -> Authentication -> URL Configuration**, add your Vercel production URL (`https://your-app.vercel.app`) to **Site URL** and **Redirect URLs**.

---

## 5. End-to-End Verification & Testing Checklist

- [ ] Teacher logs in at `/login` and lands on `/teacher`.
- [ ] Public registration is blocked; unauthenticated routes redirect to `/login`.
- [ ] Teacher uploads a PDF or JPG/PNG question paper (<= 10 MB) on **Question Paper Library**.
- [ ] Private bucket `question-papers` stores the original paper; PDF.js extracts text or Tesseract.js runs browser OCR.
- [ ] Teacher reviews OCR-extracted questions, corrects text, enters MCQ/True-False answer keys, sets marks & duration, previews test, and publishes.
- [ ] Teacher creates a manual test and saves/reuses a question in **Question Bank**.
- [ ] Teacher assigns the published test to a student with IST start time and deadline.
- [ ] Student logs in from another browser/device, sees the assigned test and notification bell alert.
- [ ] Student cannot start tests before `available_from` or after `deadline`.
- [ ] Student starts the exam; server-synced countdown timer begins and survives page refresh.
- [ ] Student answers autosave (`Saving...` -> `Saved`) and recover after temporary disconnect or refresh.
- [ ] Student submits test (or auto-submits on timeout); duplicate submission is blocked.
- [ ] MCQs and True/False are auto-evaluated inside PostgreSQL `submit_exam_attempt()`.
- [ ] Short-answer responses appear in **Teacher -> Results & Evaluation**; teacher awards partial marks + feedback.
- [ ] Student cannot see answer keys before submission or before result release.
- [ ] Teacher releases result; student views detailed result and downloads individual PDF.
- [ ] Test History, Performance Analytics charts (Recharts), PDF reports, and Excel exports reflect real database records.
- [ ] PWA installs cleanly in Chrome on Android and Desktop, launches in `standalone` display mode, and serves `/offline.html` when offline without caching Supabase data.

---

## 6. PWA Installation & Future Capacitor Android Packaging

### Installing the PWA (Android & Desktop Chrome)
1. Open the deployed HTTPS Vercel URL in **Chrome** (Android or Desktop).
2. Click the **Install App** button in the top navigation bar (or Chrome's **Install app / Add to Home screen** menu).
3. The app launches in **standalone** mode using custom icons from `public/icons/` and shares the exact same Supabase authentication and database.
4. `public/sw.js` caches only static frontend assets and `public/offline.html`; Supabase REST, Auth, Storage, answer keys, and student submissions are never cached in browser Cache Storage.

### Future Capacitor Android Packaging (Ready Out-of-the-Box)
The codebase already separates web service-worker registration (`isCapacitorNative()` check in `src/lib/pwa.ts`) and includes Android safe-area CSS (`viewport-fit=cover`, `env(safe-area-inset-*)`). When you decide to wrap `dist/` with Capacitor later:
```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init TestForge com.testforge.app --web-dir dist
npm run build
npx cap add android
npx cap sync android
npx cap open android
```
