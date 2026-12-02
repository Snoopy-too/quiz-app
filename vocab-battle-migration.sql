-- ============================================================================
-- VOCAB BATTLE (3D PAIR-WORK BATTLESHIP) MIGRATION
-- ============================================================================

-- Helper trigger function for updated_at timestamps
CREATE OR REPLACE FUNCTION public.set_vocab_battle_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. public.vocab_lists
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vocab_lists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  school_id UUID REFERENCES public.schools(id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 200),
  description TEXT,
  items JSONB NOT NULL CHECK (
    jsonb_typeof(items) = 'array'
    AND jsonb_array_length(items) BETWEEN 1 AND 100
  ),
  item_count INTEGER GENERATED ALWAYS AS (jsonb_array_length(items)) STORED,
  is_shared_school BOOLEAN NOT NULL DEFAULT false,
  source_list_id UUID REFERENCES public.vocab_lists(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vocab_lists_created_by
  ON public.vocab_lists(created_by);

CREATE INDEX IF NOT EXISTS idx_vocab_lists_school_shared
  ON public.vocab_lists(school_id)
  WHERE is_shared_school = true;

CREATE INDEX IF NOT EXISTS idx_vocab_lists_source_list_id
  ON public.vocab_lists(source_list_id);

DROP TRIGGER IF EXISTS trg_vocab_lists_updated_at ON public.vocab_lists;
CREATE TRIGGER trg_vocab_lists_updated_at
  BEFORE UPDATE ON public.vocab_lists
  FOR EACH ROW
  EXECUTE FUNCTION public.set_vocab_battle_updated_at();

-- ----------------------------------------------------------------------------
-- 2. public.teacher_battle_settings
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.teacher_battle_settings (
  teacher_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  active_vocab_list_id UUID REFERENCES public.vocab_lists(id) ON DELETE SET NULL,
  game_mode TEXT NOT NULL DEFAULT 'battleship' CHECK (game_mode IN ('battleship')),
  torpedo_travel_seconds INTEGER NOT NULL DEFAULT 12 CHECK (torpedo_travel_seconds BETWEEN 4 AND 45),
  ship_health INTEGER NOT NULL DEFAULT 5 CHECK (ship_health BETWEEN 1 AND 15),
  defense_option_count INTEGER NOT NULL DEFAULT 12 CHECK (
    defense_option_count = 0 OR defense_option_count BETWEEN 4 AND 50
  ),
  mode_options JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_teacher_battle_settings_active_list
  ON public.teacher_battle_settings(active_vocab_list_id);

DROP TRIGGER IF EXISTS trg_teacher_battle_settings_updated_at ON public.teacher_battle_settings;
CREATE TRIGGER trg_teacher_battle_settings_updated_at
  BEFORE UPDATE ON public.teacher_battle_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_vocab_battle_updated_at();

-- ----------------------------------------------------------------------------
-- 3. public.vocab_battle_matches
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vocab_battle_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pin TEXT NOT NULL CHECK (pin ~ '^[A-Z0-9]{4,8}$'),
  teacher_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  school_id UUID REFERENCES public.schools(id) ON DELETE SET NULL,
  vocab_list_id UUID REFERENCES public.vocab_lists(id) ON DELETE SET NULL,
  vocab_list_title TEXT NOT NULL,
  game_mode TEXT NOT NULL DEFAULT 'battleship',
  host_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  host_name TEXT NOT NULL DEFAULT '',
  guest_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  guest_name TEXT,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'active', 'completed', 'cancelled')),
  settings_snapshot JSONB NOT NULL,
  live_state JSONB,
  winner_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  host_hp_remaining INTEGER,
  guest_hp_remaining INTEGER,
  host_shots_fired INTEGER NOT NULL DEFAULT 0,
  guest_shots_fired INTEGER NOT NULL DEFAULT 0,
  host_intercepts INTEGER NOT NULL DEFAULT 0,
  guest_intercepts INTEGER NOT NULL DEFAULT 0,
  host_duds INTEGER NOT NULL DEFAULT 0 CHECK (host_duds >= 0),
  guest_duds INTEGER NOT NULL DEFAULT 0 CHECK (guest_duds >= 0),
  total_turns INTEGER NOT NULL DEFAULT 0,
  rematch_of_id UUID REFERENCES public.vocab_battle_matches(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uidx_vocab_battle_matches_waiting_pin
  ON public.vocab_battle_matches(pin)
  WHERE status = 'waiting';

CREATE INDEX IF NOT EXISTS idx_vocab_battle_matches_teacher_completed
  ON public.vocab_battle_matches(teacher_id, completed_at DESC)
  WHERE status = 'completed';

CREATE INDEX IF NOT EXISTS idx_vocab_battle_matches_school_id
  ON public.vocab_battle_matches(school_id);

CREATE INDEX IF NOT EXISTS idx_vocab_battle_matches_vocab_list_id
  ON public.vocab_battle_matches(vocab_list_id);

CREATE INDEX IF NOT EXISTS idx_vocab_battle_matches_host_created
  ON public.vocab_battle_matches(host_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_vocab_battle_matches_guest_created
  ON public.vocab_battle_matches(guest_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_vocab_battle_matches_winner_id
  ON public.vocab_battle_matches(winner_id);

CREATE INDEX IF NOT EXISTS idx_vocab_battle_matches_rematch_of_id
  ON public.vocab_battle_matches(rematch_of_id);

-- ----------------------------------------------------------------------------
-- 4. public.vocab_battle_missed_words
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vocab_battle_missed_words (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.vocab_battle_matches(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  vocab_list_id UUID REFERENCES public.vocab_lists(id) ON DELETE SET NULL,
  defender_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  attacker_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  pair_id TEXT NOT NULL,
  ja_text TEXT NOT NULL,
  en_text TEXT NOT NULL,
  dud_attempts INTEGER NOT NULL DEFAULT 0 CHECK (dud_attempts >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vocab_battle_missed_words_match_id
  ON public.vocab_battle_missed_words(match_id);

CREATE INDEX IF NOT EXISTS idx_vocab_battle_missed_words_teacher_list
  ON public.vocab_battle_missed_words(teacher_id, vocab_list_id);

CREATE INDEX IF NOT EXISTS idx_vocab_battle_missed_words_vocab_list_id
  ON public.vocab_battle_missed_words(vocab_list_id);

CREATE INDEX IF NOT EXISTS idx_vocab_battle_missed_words_defender_id
  ON public.vocab_battle_missed_words(defender_id);

CREATE INDEX IF NOT EXISTS idx_vocab_battle_missed_words_attacker_id
  ON public.vocab_battle_missed_words(attacker_id);

-- ----------------------------------------------------------------------------
-- 5. Row-Level Security & Grants
-- ----------------------------------------------------------------------------
REVOKE ALL ON TABLE public.vocab_lists FROM anon;
REVOKE ALL ON TABLE public.teacher_battle_settings FROM anon;
REVOKE ALL ON TABLE public.vocab_battle_matches FROM anon;
REVOKE ALL ON TABLE public.vocab_battle_missed_words FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.vocab_lists TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.teacher_battle_settings TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.vocab_battle_matches TO authenticated;
GRANT SELECT ON TABLE public.vocab_battle_missed_words TO authenticated;

ALTER TABLE public.vocab_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_battle_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vocab_battle_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vocab_battle_missed_words ENABLE ROW LEVEL SECURITY;

-- vocab_lists policies
DROP POLICY IF EXISTS "vocab_lists_select" ON public.vocab_lists;
CREATE POLICY "vocab_lists_select"
  ON public.vocab_lists FOR SELECT
  TO authenticated
  USING (
    created_by = (select auth.uid())
    OR (
      is_shared_school = true
      AND school_id IS NOT NULL
      AND school_id = (
        SELECT u.school_id
        FROM public.users u
        WHERE u.id = (select auth.uid())
      )
    )
    OR EXISTS (
      SELECT 1
      FROM public.users student
      JOIN public.teacher_battle_settings tbs
        ON tbs.teacher_id = student.teacher_id
      WHERE student.id = (select auth.uid())
        AND student.role = 'student'
        AND student.approved = true
        AND tbs.active_vocab_list_id = vocab_lists.id
    )
    OR (select public.is_superadmin())
  );

DROP POLICY IF EXISTS "vocab_lists_insert" ON public.vocab_lists;
CREATE POLICY "vocab_lists_insert"
  ON public.vocab_lists FOR INSERT
  TO authenticated
  WITH CHECK (
    (
      created_by = (select auth.uid())
      AND EXISTS (
        SELECT 1
        FROM public.users u
        WHERE u.id = (select auth.uid())
          AND u.role = 'teacher'
      )
    )
    OR (select public.is_superadmin())
  );

DROP POLICY IF EXISTS "vocab_lists_update" ON public.vocab_lists;
CREATE POLICY "vocab_lists_update"
  ON public.vocab_lists FOR UPDATE
  TO authenticated
  USING (
    created_by = (select auth.uid())
    OR (select public.is_superadmin())
  )
  WITH CHECK (
    created_by = (select auth.uid())
    OR (select public.is_superadmin())
  );

DROP POLICY IF EXISTS "vocab_lists_delete" ON public.vocab_lists;
CREATE POLICY "vocab_lists_delete"
  ON public.vocab_lists FOR DELETE
  TO authenticated
  USING (
    created_by = (select auth.uid())
    OR (select public.is_superadmin())
  );

-- teacher_battle_settings policies
DROP POLICY IF EXISTS "teacher_battle_settings_select" ON public.teacher_battle_settings;
CREATE POLICY "teacher_battle_settings_select"
  ON public.teacher_battle_settings FOR SELECT
  TO authenticated
  USING (
    teacher_id = (select auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.users student
      WHERE student.id = (select auth.uid())
        AND student.role = 'student'
        AND student.approved = true
        AND student.teacher_id = teacher_battle_settings.teacher_id
    )
    OR (select public.is_superadmin())
  );

DROP POLICY IF EXISTS "teacher_battle_settings_insert" ON public.teacher_battle_settings;
CREATE POLICY "teacher_battle_settings_insert"
  ON public.teacher_battle_settings FOR INSERT
  TO authenticated
  WITH CHECK (
    (
      teacher_id = (select auth.uid())
      AND EXISTS (
        SELECT 1
        FROM public.users u
        WHERE u.id = (select auth.uid())
          AND u.role = 'teacher'
      )
    )
    OR (select public.is_superadmin())
  );

DROP POLICY IF EXISTS "teacher_battle_settings_update" ON public.teacher_battle_settings;
CREATE POLICY "teacher_battle_settings_update"
  ON public.teacher_battle_settings FOR UPDATE
  TO authenticated
  USING (
    teacher_id = (select auth.uid())
    OR (select public.is_superadmin())
  )
  WITH CHECK (
    teacher_id = (select auth.uid())
    OR (select public.is_superadmin())
  );

DROP POLICY IF EXISTS "teacher_battle_settings_delete" ON public.teacher_battle_settings;
CREATE POLICY "teacher_battle_settings_delete"
  ON public.teacher_battle_settings FOR DELETE
  TO authenticated
  USING (
    teacher_id = (select auth.uid())
    OR (select public.is_superadmin())
  );

-- vocab_battle_matches policies
DROP POLICY IF EXISTS "vocab_battle_matches_select" ON public.vocab_battle_matches;
CREATE POLICY "vocab_battle_matches_select"
  ON public.vocab_battle_matches FOR SELECT
  TO authenticated
  USING (
    host_id = (select auth.uid())
    OR guest_id = (select auth.uid())
    OR teacher_id = (select auth.uid())
    OR (select public.is_superadmin())
  );

DROP POLICY IF EXISTS "vocab_battle_matches_update" ON public.vocab_battle_matches;
CREATE POLICY "vocab_battle_matches_update"
  ON public.vocab_battle_matches FOR UPDATE
  TO authenticated
  USING (
    host_id = (select auth.uid())
    OR guest_id = (select auth.uid())
    OR (select public.is_superadmin())
  )
  WITH CHECK (
    host_id = (select auth.uid())
    OR guest_id = (select auth.uid())
    OR (select public.is_superadmin())
  );

-- vocab_battle_missed_words policies
DROP POLICY IF EXISTS "vocab_battle_missed_words_select" ON public.vocab_battle_missed_words;
CREATE POLICY "vocab_battle_missed_words_select"
  ON public.vocab_battle_missed_words FOR SELECT
  TO authenticated
  USING (
    defender_id = (select auth.uid())
    OR attacker_id = (select auth.uid())
    OR teacher_id = (select auth.uid())
    OR (select public.is_superadmin())
  );

-- ----------------------------------------------------------------------------
-- 6. Internal PIN generator & Atomic RPCs
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.generate_vocab_battle_pin()
RETURNS TEXT
LANGUAGE plpgsql
VOLATILE
SET search_path = ''
AS $$
DECLARE
  v_chars CONSTANT TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_pin TEXT;
  v_attempt INTEGER := 0;
  v_i INTEGER;
BEGIN
  LOOP
    v_attempt := v_attempt + 1;
    v_pin := '';
    FOR v_i IN 1..4 LOOP
      v_pin := v_pin || substr(v_chars, 1 + floor(random() * length(v_chars))::int, 1);
    END LOOP;

    EXIT WHEN NOT EXISTS (
      SELECT 1
      FROM public.vocab_battle_matches m
      WHERE m.pin = v_pin
        AND m.status = 'waiting'
    );

    IF v_attempt >= 25 THEN
      RAISE EXCEPTION 'PIN_GENERATION_FAILED';
    END IF;
  END LOOP;

  RETURN v_pin;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_vocab_battle_pin() FROM PUBLIC, anon, authenticated;

-- Helper: build initial live_state JSONB
CREATE OR REPLACE FUNCTION public.build_initial_battle_live_state(
  p_items JSONB,
  p_ship_health INTEGER,
  p_attacker_role TEXT
)
RETURNS JSONB
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'seq', 1,
    'phase', 'attack_select',
    'attackerRole', p_attacker_role,
    'attackerStreak', 0,
    'turnSwitchedByStreakCap', false,
    'hostHp', p_ship_health,
    'guestHp', p_ship_health,
    'hostAmmoIds', COALESCE((SELECT jsonb_agg(elem->'id') FROM jsonb_array_elements(p_items) AS elem), '[]'::jsonb),
    'guestAmmoIds', COALESCE((SELECT jsonb_agg(elem->'id') FROM jsonb_array_elements(p_items) AS elem), '[]'::jsonb),
    'hostShotsFired', 0,
    'guestShotsFired', 0,
    'hostIntercepts', 0,
    'guestIntercepts', 0,
    'hostDuds', 0,
    'guestDuds', 0,
    'totalTurns', 0,
    'activeShot', NULL,
    'lastMissedPair', NULL,
    'missedWords', '[]'::jsonb,
    'winnerRole', NULL,
    'finishReason', NULL
  );
$$;

REVOKE ALL ON FUNCTION public.build_initial_battle_live_state(JSONB, INTEGER, TEXT) FROM PUBLIC, anon, authenticated;

-- RPC 1: Create waiting Vocab Battle match
CREATE OR REPLACE FUNCTION public.create_vocab_battle_match()
RETURNS public.vocab_battle_matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_student RECORD;
  v_settings public.teacher_battle_settings%ROWTYPE;
  v_list public.vocab_lists%ROWTYPE;
  v_pin TEXT;
  v_snapshot JSONB;
  v_match public.vocab_battle_matches%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT id, name, email, role, approved, teacher_id, school_id
  INTO v_student
  FROM public.users
  WHERE id = v_uid;

  IF NOT FOUND OR v_student.role <> 'student' OR COALESCE(v_student.approved, false) = false THEN
    RAISE EXCEPTION 'STUDENT_NOT_APPROVED';
  END IF;

  IF v_student.teacher_id IS NULL THEN
    RAISE EXCEPTION 'NO_TEACHER_LINKED';
  END IF;

  SELECT *
  INTO v_settings
  FROM public.teacher_battle_settings
  WHERE teacher_id = v_student.teacher_id;

  IF NOT FOUND OR v_settings.active_vocab_list_id IS NULL THEN
    RAISE EXCEPTION 'NO_ACTIVE_VOCAB_LIST';
  END IF;

  SELECT *
  INTO v_list
  FROM public.vocab_lists
  WHERE id = v_settings.active_vocab_list_id;

  IF NOT FOUND OR jsonb_array_length(v_list.items) < 1 THEN
    RAISE EXCEPTION 'NO_ACTIVE_VOCAB_LIST';
  END IF;

  -- Cancel stale waiting matches hosted by this student
  UPDATE public.vocab_battle_matches
  SET status = 'cancelled'
  WHERE host_id = v_uid
    AND status = 'waiting';

  v_pin := public.generate_vocab_battle_pin();

  v_snapshot := jsonb_build_object(
    'torpedoTravelSeconds', v_settings.torpedo_travel_seconds,
    'shipHealth', v_settings.ship_health,
    'defenseOptionCount', v_settings.defense_option_count,
    'items', v_list.items
  );

  INSERT INTO public.vocab_battle_matches (
    pin,
    teacher_id,
    school_id,
    vocab_list_id,
    vocab_list_title,
    game_mode,
    host_id,
    host_name,
    status,
    settings_snapshot,
    host_hp_remaining,
    guest_hp_remaining
  )
  VALUES (
    v_pin,
    v_student.teacher_id,
    v_student.school_id,
    v_list.id,
    v_list.title,
    v_settings.game_mode,
    v_uid,
    COALESCE(NULLIF(trim(v_student.name), ''), split_part(COALESCE(v_student.email, 'Student'), '@', 1)),
    'waiting',
    v_snapshot,
    v_settings.ship_health,
    v_settings.ship_health
  )
  RETURNING * INTO v_match;

  RETURN v_match;
END;
$$;

REVOKE ALL ON FUNCTION public.create_vocab_battle_match() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_vocab_battle_match() TO authenticated;

-- RPC 2: Join waiting Vocab Battle match by 4-char PIN
CREATE OR REPLACE FUNCTION public.join_vocab_battle_match(p_pin TEXT)
RETURNS public.vocab_battle_matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_guest RECORD;
  v_match public.vocab_battle_matches%ROWTYPE;
  v_clean_pin TEXT := upper(trim(coalesce(p_pin, '')));
  v_first_attacker TEXT;
  v_ship_health INTEGER;
  v_live_state JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  IF v_clean_pin = '' THEN
    RAISE EXCEPTION 'MATCH_NOT_FOUND';
  END IF;

  SELECT id, name, email, role, approved, teacher_id, school_id
  INTO v_guest
  FROM public.users
  WHERE id = v_uid;

  IF NOT FOUND OR v_guest.role <> 'student' OR COALESCE(v_guest.approved, false) = false THEN
    RAISE EXCEPTION 'STUDENT_NOT_APPROVED';
  END IF;

  SELECT *
  INTO v_match
  FROM public.vocab_battle_matches
  WHERE pin = v_clean_pin
    AND status = 'waiting'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'MATCH_NOT_FOUND';
  END IF;

  IF v_match.host_id = v_uid THEN
    RAISE EXCEPTION 'CANNOT_JOIN_OWN_MATCH';
  END IF;

  IF NOT (
    (v_match.school_id IS NOT NULL AND v_guest.school_id IS NOT NULL AND v_match.school_id = v_guest.school_id)
    OR v_match.teacher_id = v_guest.teacher_id
  ) THEN
    RAISE EXCEPTION 'DIFFERENT_SCHOOL';
  END IF;

  v_first_attacker := CASE WHEN random() < 0.5 THEN 'host' ELSE 'guest' END;
  v_ship_health := GREATEST(1, COALESCE((v_match.settings_snapshot->>'shipHealth')::int, 5));
  v_live_state := public.build_initial_battle_live_state(
    v_match.settings_snapshot->'items',
    v_ship_health,
    v_first_attacker
  );

  UPDATE public.vocab_battle_matches
  SET
    guest_id = v_uid,
    guest_name = COALESCE(NULLIF(trim(v_guest.name), ''), split_part(COALESCE(v_guest.email, 'Student'), '@', 1)),
    status = 'active',
    started_at = now(),
    host_hp_remaining = v_ship_health,
    guest_hp_remaining = v_ship_health,
    live_state = v_live_state
  WHERE id = v_match.id
  RETURNING * INTO v_match;

  RETURN v_match;
END;
$$;

REVOKE ALL ON FUNCTION public.join_vocab_battle_match(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_vocab_battle_match(TEXT) TO authenticated;

-- RPC 3: Idempotent Match Completion + Missed Words Logging
CREATE OR REPLACE FUNCTION public.finalize_vocab_battle_match(
  p_match_id UUID,
  p_winner_id UUID,
  p_host_hp INTEGER,
  p_guest_hp INTEGER,
  p_host_shots INTEGER,
  p_guest_shots INTEGER,
  p_host_intercepts INTEGER,
  p_guest_intercepts INTEGER,
  p_host_duds INTEGER,
  p_guest_duds INTEGER,
  p_total_turns INTEGER,
  p_missed_words JSONB DEFAULT '[]'::jsonb
)
RETURNS public.vocab_battle_matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_match public.vocab_battle_matches%ROWTYPE;
  v_host_hp INTEGER := GREATEST(0, COALESCE(p_host_hp, 0));
  v_guest_hp INTEGER := GREATEST(0, COALESCE(p_guest_hp, 0));
  v_host_shots INTEGER := GREATEST(0, COALESCE(p_host_shots, 0));
  v_guest_shots INTEGER := GREATEST(0, COALESCE(p_guest_shots, 0));
  v_host_intercepts INTEGER := GREATEST(0, COALESCE(p_host_intercepts, 0));
  v_guest_intercepts INTEGER := GREATEST(0, COALESCE(p_guest_intercepts, 0));
  v_host_duds INTEGER := GREATEST(0, COALESCE(p_host_duds, 0));
  v_guest_duds INTEGER := GREATEST(0, COALESCE(p_guest_duds, 0));
  v_total_turns INTEGER := GREATEST(0, COALESCE(p_total_turns, 0));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT *
  INTO v_match
  FROM public.vocab_battle_matches
  WHERE id = p_match_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'MATCH_NOT_FOUND';
  END IF;

  IF v_uid <> v_match.host_id AND v_uid <> COALESCE(v_match.guest_id, v_match.host_id) THEN
    RAISE EXCEPTION 'NOT_MATCH_PARTICIPANT';
  END IF;

  IF v_match.status = 'completed' THEN
    RETURN v_match;
  END IF;

  IF v_match.status <> 'active' THEN
    RAISE EXCEPTION 'MATCH_NOT_ACTIVE';
  END IF;

  IF p_winner_id IS NULL THEN
    IF v_host_hp <= 0
       OR v_guest_hp <= 0
       OR v_host_hp <> v_guest_hp
       OR v_host_duds <> v_guest_duds
       OR v_host_intercepts <> v_guest_intercepts THEN
      RAISE EXCEPTION 'INVALID_DRAW';
    END IF;
  ELSIF p_winner_id IS DISTINCT FROM v_match.host_id
    AND p_winner_id IS DISTINCT FROM v_match.guest_id THEN
    RAISE EXCEPTION 'INVALID_WINNER';
  END IF;

  UPDATE public.vocab_battle_matches
  SET
    status = 'completed',
    winner_id = p_winner_id,
    host_hp_remaining = v_host_hp,
    guest_hp_remaining = v_guest_hp,
    host_shots_fired = v_host_shots,
    guest_shots_fired = v_guest_shots,
    host_intercepts = v_host_intercepts,
    guest_intercepts = v_guest_intercepts,
    host_duds = v_host_duds,
    guest_duds = v_guest_duds,
    total_turns = v_total_turns,
    live_state = CASE
      WHEN live_state IS NOT NULL THEN
        live_state || jsonb_build_object(
          'phase', 'finished',
          'hostHp', v_host_hp,
          'guestHp', v_guest_hp,
          'hostShotsFired', v_host_shots,
          'guestShotsFired', v_guest_shots,
          'hostIntercepts', v_host_intercepts,
          'guestIntercepts', v_guest_intercepts,
          'hostDuds', v_host_duds,
          'guestDuds', v_guest_duds,
          'totalTurns', v_total_turns,
          'activeShot', NULL,
          'winnerRole', CASE
            WHEN p_winner_id = v_match.host_id THEN 'host'
            WHEN p_winner_id = v_match.guest_id THEN 'guest'
            ELSE NULL
          END,
          'finishReason', CASE
            WHEN v_host_hp <= 0 OR v_guest_hp <= 0 THEN 'ship_sunk'
            ELSE 'ammo_depleted'
          END
        )
      ELSE live_state
    END,
    completed_at = now()
  WHERE id = v_match.id
  RETURNING * INTO v_match;

  IF jsonb_typeof(p_missed_words) = 'array' AND jsonb_array_length(p_missed_words) > 0 THEN
    INSERT INTO public.vocab_battle_missed_words (
      match_id,
      teacher_id,
      vocab_list_id,
      defender_id,
      attacker_id,
      pair_id,
      ja_text,
      en_text,
      dud_attempts
    )
    SELECT
      v_match.id,
      v_match.teacher_id,
      v_match.vocab_list_id,
      CASE
        WHEN (elem->>'defenderRole') = 'host' THEN v_match.host_id
        ELSE v_match.guest_id
      END,
      CASE
        WHEN (elem->>'defenderRole') = 'host' THEN v_match.guest_id
        ELSE v_match.host_id
      END,
      COALESCE(elem->>'pairId', ''),
      COALESCE(elem->>'ja', ''),
      COALESCE(elem->>'en', ''),
      GREATEST(0, COALESCE((elem->>'dudAttempts')::int, 0))
    FROM jsonb_array_elements(p_missed_words) AS elem
    WHERE v_match.guest_id IS NOT NULL
      AND COALESCE(elem->>'pairId', '') <> ''
      AND COALESCE(elem->>'ja', '') <> ''
      AND COALESCE(elem->>'en', '') <> '';
  END IF;

  RETURN v_match;
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_vocab_battle_match(UUID, UUID, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalize_vocab_battle_match(UUID, UUID, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, JSONB) TO authenticated;

-- RPC 4: Idempotent Instant Rematch
CREATE OR REPLACE FUNCTION public.create_vocab_battle_rematch(p_previous_match_id UUID)
RETURNS public.vocab_battle_matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prev public.vocab_battle_matches%ROWTYPE;
  v_existing public.vocab_battle_matches%ROWTYPE;
  v_settings public.teacher_battle_settings%ROWTYPE;
  v_list public.vocab_lists%ROWTYPE;
  v_snapshot JSONB;
  v_vocab_list_id UUID;
  v_vocab_list_title TEXT;
  v_ship_health INTEGER;
  v_first_attacker TEXT;
  v_live_state JSONB;
  v_pin TEXT;
  v_next public.vocab_battle_matches%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT *
  INTO v_prev
  FROM public.vocab_battle_matches
  WHERE id = p_previous_match_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'MATCH_NOT_FOUND';
  END IF;

  IF v_uid <> v_prev.host_id AND v_uid <> COALESCE(v_prev.guest_id, v_prev.host_id) THEN
    RAISE EXCEPTION 'NOT_MATCH_PARTICIPANT';
  END IF;

  IF v_prev.guest_id IS NULL THEN
    RAISE EXCEPTION 'CANNOT_REMATCH_SOLO';
  END IF;

  -- Idempotency check if both students tap Rematch simultaneously
  SELECT *
  INTO v_existing
  FROM public.vocab_battle_matches
  WHERE rematch_of_id = p_previous_match_id
  ORDER BY created_at DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN v_existing;
  END IF;

  -- Prefer latest active settings from the teacher, fallback to previous snapshot
  v_vocab_list_id := v_prev.vocab_list_id;
  v_vocab_list_title := v_prev.vocab_list_title;
  v_snapshot := v_prev.settings_snapshot;

  SELECT *
  INTO v_settings
  FROM public.teacher_battle_settings
  WHERE teacher_id = v_prev.teacher_id;

  IF FOUND AND v_settings.active_vocab_list_id IS NOT NULL THEN
    SELECT *
    INTO v_list
    FROM public.vocab_lists
    WHERE id = v_settings.active_vocab_list_id;

    IF FOUND AND jsonb_array_length(v_list.items) >= 1 THEN
      v_vocab_list_id := v_list.id;
      v_vocab_list_title := v_list.title;
      v_snapshot := jsonb_build_object(
        'torpedoTravelSeconds', v_settings.torpedo_travel_seconds,
        'shipHealth', v_settings.ship_health,
        'defenseOptionCount', v_settings.defense_option_count,
        'items', v_list.items
      );
    END IF;
  END IF;

  v_ship_health := GREATEST(1, COALESCE((v_snapshot->>'shipHealth')::int, 5));
  v_first_attacker := CASE
    WHEN v_prev.winner_id = v_prev.host_id THEN 'guest'
    WHEN v_prev.winner_id = v_prev.guest_id THEN 'host'
    ELSE 'host'
  END;

  v_live_state := public.build_initial_battle_live_state(
    v_snapshot->'items',
    v_ship_health,
    v_first_attacker
  );

  v_pin := public.generate_vocab_battle_pin();

  INSERT INTO public.vocab_battle_matches (
    pin,
    teacher_id,
    school_id,
    vocab_list_id,
    vocab_list_title,
    game_mode,
    host_id,
    host_name,
    guest_id,
    guest_name,
    status,
    settings_snapshot,
    live_state,
    host_hp_remaining,
    guest_hp_remaining,
    rematch_of_id,
    started_at
  )
  VALUES (
    v_pin,
    v_prev.teacher_id,
    v_prev.school_id,
    v_vocab_list_id,
    v_vocab_list_title,
    v_prev.game_mode,
    v_prev.host_id,
    v_prev.host_name,
    v_prev.guest_id,
    v_prev.guest_name,
    'active',
    v_snapshot,
    v_live_state,
    v_ship_health,
    v_ship_health,
    p_previous_match_id,
    now()
  )
  RETURNING * INTO v_next;

  RETURN v_next;
END;
$$;

REVOKE ALL ON FUNCTION public.create_vocab_battle_rematch(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_vocab_battle_rematch(UUID) TO authenticated;
