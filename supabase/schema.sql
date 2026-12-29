-- ExamForge Persistent Cloud Schema for Supabase (PostgreSQL)
-- Project: rudjdpnltcenvipuqerf
-- Run this once in Supabase SQL Editor (or via Supabase MCP execute_sql)

-- 1. User-edited answer keys and live AI-generated questions (overrides/additions to static JSON bank)
CREATE TABLE IF NOT EXISTS public.ef_questions_custom (
  id TEXT PRIMARY KEY,
  exam_id TEXT NOT NULL,
  section_id TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  topic_id TEXT NOT NULL,
  question_en TEXT NOT NULL,
  question_hi TEXT NOT NULL,
  option_a_en TEXT NOT NULL,
  option_b_en TEXT NOT NULL,
  option_c_en TEXT NOT NULL,
  option_d_en TEXT NOT NULL,
  option_a_hi TEXT NOT NULL,
  option_b_hi TEXT NOT NULL,
  option_c_hi TEXT NOT NULL,
  option_d_hi TEXT NOT NULL,
  correct_option TEXT NOT NULL,
  explanation_en TEXT DEFAULT '',
  explanation_hi TEXT DEFAULT '',
  difficulty TEXT NOT NULL DEFAULT 'medium',
  question_type TEXT NOT NULL DEFAULT 'conceptual',
  subtopic_tag TEXT DEFAULT '',
  source TEXT NOT NULL DEFAULT 'user_verified',
  verified INTEGER NOT NULL DEFAULT 1,
  confidence_score DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Generated exam papers
CREATE TABLE IF NOT EXISTS public.ef_papers (
  id TEXT PRIMARY KEY,
  exam_id TEXT NOT NULL,
  title TEXT NOT NULL,
  mode TEXT NOT NULL,
  total_questions INTEGER NOT NULL,
  duration_minutes INTEGER NOT NULL,
  max_marks DOUBLE PRECISION NOT NULL,
  marks_correct DOUBLE PRECISION NOT NULL,
  marks_incorrect DOUBLE PRECISION NOT NULL,
  ai_generated_count INTEGER NOT NULL DEFAULT 0,
  bank_used_count INTEGER NOT NULL DEFAULT 0,
  metadata_json TEXT DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Ordered question IDs belonging to each paper
CREATE TABLE IF NOT EXISTS public.ef_paper_questions (
  paper_id TEXT NOT NULL REFERENCES public.ef_papers(id) ON DELETE CASCADE,
  q_order INTEGER NOT NULL,
  question_id TEXT NOT NULL,
  PRIMARY KEY (paper_id, q_order)
);

CREATE INDEX IF NOT EXISTS idx_ef_pq_paper ON public.ef_paper_questions(paper_id);

-- 4. Test attempts (supports both in_progress auto-saved state AND submitted analytics)
CREATE TABLE IF NOT EXISTS public.ef_attempts (
  id TEXT PRIMARY KEY,
  paper_id TEXT NOT NULL REFERENCES public.ef_papers(id) ON DELETE CASCADE,
  exam_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'in_progress',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  submitted_at TIMESTAMPTZ,
  last_saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  current_index INTEGER NOT NULL DEFAULT 0,
  remaining_sec INTEGER,
  lang_mode TEXT NOT NULL DEFAULT 'bilingual',
  time_spent_sec INTEGER NOT NULL DEFAULT 0,
  score DOUBLE PRECISION,
  max_marks DOUBLE PRECISION,
  correct_count INTEGER,
  incorrect_count INTEGER,
  unattempted_count INTEGER,
  accuracy_pct DOUBLE PRECISION,
  analytics_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_ef_attempts_exam_status ON public.ef_attempts(exam_id, status, last_saved_at DESC);

-- 5. Per-question auto-saved & submitted answers (including Confident/Guess tag)
CREATE TABLE IF NOT EXISTS public.ef_attempt_answers (
  attempt_id TEXT NOT NULL REFERENCES public.ef_attempts(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  q_order INTEGER NOT NULL,
  selected_option TEXT,
  confidence_tag TEXT NOT NULL DEFAULT 'confident',
  marked_for_review INTEGER NOT NULL DEFAULT 0,
  time_spent_sec INTEGER NOT NULL DEFAULT 0,
  is_correct INTEGER,
  marks_awarded DOUBLE PRECISION,
  PRIMARY KEY (attempt_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_ef_aa_attempt ON public.ef_attempt_answers(attempt_id);

-- Lock down public anon access via RLS (server uses service_role key which bypasses RLS safely)
ALTER TABLE public.ef_questions_custom ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ef_papers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ef_paper_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ef_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ef_attempt_answers ENABLE ROW LEVEL SECURITY;

-- 6. Unified cloud state management (active track, syllabus mastery checklist, games XP/streaks, AI chat history)
CREATE TABLE IF NOT EXISTS public.ef_user_state (
  state_key TEXT PRIMARY KEY,
  value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Saved Newspaper PDF & Live News Analyses (Prelims + Mains GS1-4 notes + MCQ quiz)
CREATE TABLE IF NOT EXISTS public.ef_saved_notes (
  id TEXT PRIMARY KEY,
  edition_title TEXT NOT NULL,
  focus_area TEXT NOT NULL DEFAULT '',
  executive_summary TEXT NOT NULL DEFAULT '',
  analysis_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ef_saved_notes_created_at
  ON public.ef_saved_notes(created_at DESC);

-- 8. Saved Code-to-Diagram Visual Explainers (SVG infographics)
CREATE TABLE IF NOT EXISTS public.ef_saved_diagrams (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  style TEXT NOT NULL DEFAULT 'auto',
  track TEXT NOT NULL DEFAULT 'upsc',
  svg TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ef_saved_diagrams_track_created
  ON public.ef_saved_diagrams(track, created_at DESC);

ALTER TABLE public.ef_user_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ef_saved_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ef_saved_diagrams ENABLE ROW LEVEL SECURITY;
