export type UserRole = 'teacher' | 'student';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type TestStatus = 'draft' | 'published' | 'archived';
export type QuestionType = 'mcq' | 'true_false' | 'short_answer';
export type AssignmentStatus =
  | 'scheduled'
  | 'available'
  | 'in_progress'
  | 'submitted'
  | 'needs_evaluation'
  | 'evaluated'
  | 'expired';

export type AttemptStatus =
  | 'in_progress'
  | 'submitted'
  | 'awaiting_evaluation'
  | 'partially_evaluated'
  | 'completed';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface TeacherSettings {
  teacher_id: string;
  default_duration_minutes: number;
  default_marks_per_question: number;
  default_instructions: string;
  timezone: string;
  theme: 'light' | 'dark' | 'system';
  updated_at: string;
}

export interface QuestionOption {
  id: string;
  text: string;
}

export interface TestRecord {
  id: string;
  teacher_id: string;
  title: string;
  subject: string;
  topic: string;
  description: string;
  difficulty: Difficulty;
  duration_minutes: number;
  total_marks: number;
  instructions: string;
  status: TestStatus;
  source_type: 'manual' | 'ocr' | 'duplicated';
  available_from: string | null;
  deadline: string | null;
  created_at: string;
  updated_at: string;
}

export interface QuestionRecord {
  id: string;
  test_id: string;
  question_text: string;
  question_type: QuestionType;
  options: QuestionOption[];
  marks: number;
  topic: string;
  image_path: string | null;
  ocr_confidence: number | null;
  needs_review: boolean;
  display_order: number;
  created_at: string;
}

export interface AnswerKeyRecord {
  id: string;
  question_id: string;
  correct_answer: string | null;
  expected_answer: string | null;
  marking_guidelines: string | null;
  explanation: string | null;
  created_at: string;
  updated_at: string;
}

export interface QuestionBankRecord {
  id: string;
  teacher_id: string;
  subject: string;
  topic: string;
  difficulty: Difficulty;
  question_text: string;
  question_type: QuestionType;
  options: QuestionOption[];
  correct_answer: string | null;
  expected_answer: string | null;
  marking_guidelines: string | null;
  explanation: string | null;
  marks: number;
  image_path: string | null;
  created_at: string;
  updated_at: string;
}

export interface AssignmentRecord {
  id: string;
  test_id: string;
  student_id: string;
  assigned_by: string;
  available_from: string;
  deadline: string;
  duration_minutes: number;
  max_attempts: number;
  allow_result_visibility: boolean;
  instructions: string | null;
  status: AssignmentStatus;
  created_at: string;
  updated_at: string;
  tests?: TestRecord;
  student?: Profile;
}

export interface AttemptRecord {
  id: string;
  assignment_id: string;
  student_id: string;
  attempt_number: number;
  started_at: string;
  expires_at: string;
  submitted_at: string | null;
  time_taken_seconds: number | null;
  status: AttemptStatus;
  auto_marks: number;
  manual_marks: number;
  obtained_marks: number;
  total_marks: number;
  percentage: number;
  correct_count: number;
  incorrect_count: number;
  unanswered_count: number;
  result_released: boolean;
  released_at: string | null;
  created_at: string;
}

export interface AttemptAnswerRecord {
  id: string;
  attempt_id: string;
  question_id: string;
  answer: string;
  marked_for_review: boolean;
  is_correct: boolean | null;
  awarded_marks: number;
  teacher_feedback: string;
  evaluated_by: string | null;
  evaluated_at: string | null;
  updated_at: string;
}

export interface TestFileRecord {
  id: string;
  teacher_id: string;
  test_id: string | null;
  file_name: string;
  storage_path: string;
  file_type: 'pdf' | 'jpg' | 'jpeg' | 'png';
  file_size_bytes: number;
  ocr_status: 'pending' | 'processing' | 'completed' | 'failed';
  created_at: string;
}

export interface NotificationRecord {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: 'assignment' | 'deadline' | 'submission' | 'result' | 'evaluation' | 'info';
  related_id: string | null;
  is_read: boolean;
  created_at: string;
}

export interface EditableQuestion {
  tempId: string;
  id?: string;
  question_text: string;
  question_type: QuestionType;
  options: QuestionOption[];
  marks: number;
  topic: string;
  image_path: string | null;
  ocr_confidence: number | null;
  needs_review: boolean;
  correct_answer: string;
  expected_answer: string;
  marking_guidelines: string;
  explanation: string;
}

export interface ReviewItem {
  attempt_answer_id: string | null;
  question_id: string;
  display_order: number;
  question_text: string;
  question_type: QuestionType;
  options: QuestionOption[];
  topic: string;
  image_path: string | null;
  max_marks: number;
  student_answer: string;
  is_correct: boolean | null;
  awarded_marks: number;
  teacher_feedback: string;
  evaluated_at: string | null;
  correct_answer: string | null;
  expected_answer: string | null;
  marking_guidelines: string | null;
  explanation: string | null;
}

export interface AttemptReviewPayload {
  attempt: AttemptRecord;
  assignment: AssignmentRecord;
  test: TestRecord;
  student: { id: string; full_name: string; email: string };
  items: ReviewItem[];
}
