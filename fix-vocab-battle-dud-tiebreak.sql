-- ============================================================================
-- VOCAB BATTLE: FEWEST DUDS TIE-BREAKER & CUMULATIVE DUD TRACKING
-- ============================================================================
-- Adds cumulative host_duds / guest_duds columns to vocab_battle_matches and
-- provides finalize_vocab_battle_match (keeping legacy complete_vocab_battle_match
-- intact for zero-downtime compatibility with cached browser sessions).

ALTER TABLE public.vocab_battle_matches
  ADD COLUMN IF NOT EXISTS host_duds INTEGER NOT NULL DEFAULT 0 CHECK (host_duds >= 0),
  ADD COLUMN IF NOT EXISTS guest_duds INTEGER NOT NULL DEFAULT 0 CHECK (guest_duds >= 0);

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
    -- Draws are only valid when both ships survived with tied HP, duds, and intercepts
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
