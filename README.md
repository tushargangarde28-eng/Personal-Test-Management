# TestForge — Personal Online Test Management System

A production-ready, free-tier-compatible online examination platform built with **React + TypeScript + Vite + Tailwind CSS** and **Supabase (PostgreSQL, Auth, Private Storage, RLS, RPCs)**.

## Key Capabilities

- **Role-Based Security**: Teacher/Admin and Student portals protected by Supabase Auth, PostgreSQL Row Level Security (RLS), and `SECURITY DEFINER` RPCs. Answer keys are strictly isolated from students until results are released.
- **Manual & OCR Test Creation**: Create MCQ, True/False, and Short Answer tests manually, reuse questions via a decoupled **Question Bank**, or upload PDF/JPG/PNG papers using in-browser **PDF.js** + **Tesseract.js** OCR with mandatory teacher verification.
- **Student Examination Portal**: Distraction-free interface with server-synced countdown timer, question navigator, mark-for-review, debounced autosave with offline retry queue, and automatic submission on timeout.
- **Hybrid Evaluation**: Automatic PostgreSQL grading for objective questions, manual partial-mark + feedback evaluation for short answers with immutable `evaluation_history`, and controlled result release.
- **Analytics & Reports**: Recharts performance dashboards, complete Test History with filters/duplication, browser-generated **jsPDF** reports, and multi-sheet **SheetJS (.xlsx)** exports.
- **IST Timezone (`Asia/Kolkata`)**: All dates stored in UTC and displayed in `DD/MM/YYYY` IST.

## Documentation

- Architecture & Schema: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- Setup, Supabase, GitHub & Vercel Deployment: [`docs/SETUP_AND_DEPLOYMENT.md`](docs/SETUP_AND_DEPLOYMENT.md)
