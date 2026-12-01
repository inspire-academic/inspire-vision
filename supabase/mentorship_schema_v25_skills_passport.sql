-- ============================================
-- INSPIRE MENTORSHIP — v25: Skills & Character Passport
-- Run this in Supabase SQL Editor (after v24)
-- Project: Inspire Ecosystem (ygtsrdwoikqnrbexjrtl)
-- ============================================
-- Eric's call (2026-12-01): a growing record of what a young person has
-- done and shown, confirmed by their mentor, that they can download and
-- use for UCAS statements, job/apprenticeship applications and Duke of
-- Edinburgh.
--
-- Two kinds of entry, and only ONE of them lives in this table:
--   * Automatic: goals the mentee completed (mentorship.goals.status =
--     'completed') and Vocation stages their mentor has reviewed
--     (vocation_stage_progress.status IN ('mentor_reviewed','complete')).
--     These are NOT copied here — the Passport page derives them at read
--     time, so they can never drift out of step with the source rows.
--   * Added by the mentee: volunteering, leadership, a project, a
--     character strength shown in a real moment, a course/certificate.
--     These live in mentorship.passport_entries and must be confirmed by
--     the mentee's current mentor before they count.
--
-- Trust rules (the reason this table exists as more than a list):
--   * a mentee can add an entry, and edit/delete it ONLY while it's
--     'pending' or 'returned' — never once 'confirmed';
--   * a mentee can never set an entry to 'confirmed' themselves: every
--     student policy's WITH CHECK pins status = 'pending' and the review
--     fields to NULL;
--   * only a mentor with an ACTIVE mentor_assignments row for that mentee
--     can confirm or send back, and only through review_passport_entry()
--     below (SECURITY DEFINER, re-checks the assignment itself) — there is
--     no mentor UPDATE policy on the table at all. Same pattern as
--     mark_message_read() in v10.
--
-- Idempotent throughout, matching the v3+ convention — safe to re-run.
-- ============================================

CREATE TABLE IF NOT EXISTS mentorship.passport_entries (
  id           uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  student_id   uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('volunteering','leadership','project','character','course')),
  title        text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  description  text CHECK (description IS NULL OR char_length(description) <= 1000),
  happened_on  date,
  hours        numeric(6,1) CHECK (hours IS NULL OR (hours > 0 AND hours <= 5000)),
  strength     text CHECK (strength IS NULL OR char_length(strength) <= 40), -- for kind='character'; same keys as onboarding/strengths.html
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','returned')),
  mentor_note  text CHECK (mentor_note IS NULL OR char_length(mentor_note) <= 500),
  reviewed_by  uuid REFERENCES auth.users(id),
  reviewed_at  timestamptz,
  created_at   timestamptz DEFAULT now(),
  updated_at   timestamptz DEFAULT now()
);

ALTER TABLE mentorship.passport_entries ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS passport_entries_student_idx ON mentorship.passport_entries (student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS passport_entries_pending_idx ON mentorship.passport_entries (student_id) WHERE status = 'pending';

-- ── Mentee (owner) policies ──────────────────────────────────
DROP POLICY IF EXISTS "Students view own passport entries" ON mentorship.passport_entries;
CREATE POLICY "Students view own passport entries"
  ON mentorship.passport_entries FOR SELECT
  USING (auth.uid() = student_id);

DROP POLICY IF EXISTS "Students add own passport entries as pending" ON mentorship.passport_entries;
CREATE POLICY "Students add own passport entries as pending"
  ON mentorship.passport_entries FOR INSERT
  WITH CHECK (
    auth.uid() = student_id
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
  );

-- Editing (including resubmitting a 'returned' entry) always puts it back
-- to 'pending' for the mentor to look at again; a confirmed entry can't be
-- touched (USING excludes it).
DROP POLICY IF EXISTS "Students edit own unconfirmed passport entries" ON mentorship.passport_entries;
CREATE POLICY "Students edit own unconfirmed passport entries"
  ON mentorship.passport_entries FOR UPDATE
  USING (auth.uid() = student_id AND status IN ('pending','returned'))
  WITH CHECK (
    auth.uid() = student_id
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
  );

DROP POLICY IF EXISTS "Students delete own unconfirmed passport entries" ON mentorship.passport_entries;
CREATE POLICY "Students delete own unconfirmed passport entries"
  ON mentorship.passport_entries FOR DELETE
  USING (auth.uid() = student_id AND status IN ('pending','returned'));

-- ── Mentor policy: read only, for their active mentees ───────
DROP POLICY IF EXISTS "Mentors view assigned students passport entries" ON mentorship.passport_entries;
CREATE POLICY "Mentors view assigned students passport entries"
  ON mentorship.passport_entries FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM mentorship.mentor_assignments a
      WHERE a.mentor_id = auth.uid()
        AND a.student_id = passport_entries.student_id
        AND a.status = 'active'
    )
  );

-- Same schema-wide default as every prior migration in this series; the
-- policies above are what actually restrict access.
GRANT ALL ON ALL TABLES IN SCHEMA mentorship TO anon, authenticated;

-- ============================================
-- review_passport_entry(entry_id, decision, note) — the ONLY way an entry
-- becomes 'confirmed' or 'returned'. SECURITY DEFINER so it can update a
-- row despite there being no mentor UPDATE policy; it re-checks, inside,
-- that the caller is the ACTIVE mentor of the entry's mentee and that the
-- entry is still pending. Returns the new status, or raises.
-- ============================================
CREATE OR REPLACE FUNCTION mentorship.review_passport_entry(entry_id uuid, decision text, note text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = mentorship, pg_temp
AS $$
DECLARE
  e mentorship.passport_entries%ROWTYPE;
BEGIN
  IF decision NOT IN ('confirmed','returned') THEN
    RAISE EXCEPTION 'decision must be confirmed or returned';
  END IF;
  IF decision = 'returned' AND (note IS NULL OR btrim(note) = '') THEN
    RAISE EXCEPTION 'please add a short note saying what to change';
  END IF;

  SELECT * INTO e FROM mentorship.passport_entries WHERE id = entry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'entry not found';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM mentorship.mentor_assignments a
    WHERE a.mentor_id = auth.uid() AND a.student_id = e.student_id AND a.status = 'active'
  ) THEN
    RAISE EXCEPTION 'not your mentee';
  END IF;
  IF e.status <> 'pending' THEN
    RAISE EXCEPTION 'this entry has already been reviewed';
  END IF;

  UPDATE mentorship.passport_entries
     SET status = decision,
         mentor_note = NULLIF(btrim(left(coalesce(note, ''), 500)), ''),
         reviewed_by = auth.uid(),
         reviewed_at = now(),
         updated_at = now()
   WHERE id = entry_id;
  RETURN decision;
END;
$$;

REVOKE ALL ON FUNCTION mentorship.review_passport_entry(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mentorship.review_passport_entry(uuid, text, text) TO authenticated;
