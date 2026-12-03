const STATUS_STYLES: Record<string, string> = {
  // Test status
  draft: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  published: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300',
  archived: 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400',
  // Assignment status
  scheduled: 'bg-sky-100 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300',
  available: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300',
  in_progress: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  submitted: 'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300',
  needs_evaluation: 'bg-purple-100 text-purple-700 dark:bg-purple-950/70 dark:text-purple-300',
  evaluated: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300',
  expired: 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300',
  // Attempt / Result status
  awaiting_evaluation: 'bg-purple-100 text-purple-700 dark:bg-purple-950/70 dark:text-purple-300',
  partially_evaluated: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  completed: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300',
  // Difficulty
  easy: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  medium: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  hard: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
  // Active state
  active: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300',
  inactive: 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300',
};

const STATUS_LABELS: Record<string, string> = {
  in_progress: 'In Progress',
  needs_evaluation: 'Needs Evaluation',
  awaiting_evaluation: 'Awaiting Evaluation',
  partially_evaluated: 'Partially Evaluated',
};

export function StatusBadge({ status }: { status: string }) {
  const key = status.toLowerCase();
  const style = STATUS_STYLES[key] ?? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
  const label = STATUS_LABELS[key] ?? key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${style}`}>
      {label}
    </span>
  );
}
