import { useState, useEffect, useRef, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { supabase } from "../supabaseClient";
import { calculateTotalQuizTime, calculateDefusePenalty } from "../utils/defuseMode";

export default function useTeacherSession(sessionId) {
  const { t } = useTranslation();
  const [session, setSession] = useState(null);
  const [quiz, setQuiz] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [shuffledQuestions, setShuffledQuestions] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [teams, setTeams] = useState([]);
  const [theme, setTheme] = useState(null);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [questionOrder, setQuestionOrder] = useState(null);
  const [showResults, setShowResults] = useState(false);
  const [questionResults, setQuestionResults] = useState([]);
  const [liveAnswers, setLiveAnswers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showModeSelection, setShowModeSelection] = useState(true);
  const [selectedMode, setSelectedMode] = useState("classic");
  const [isThinkingTime, setIsThinkingTime] = useState(false);
  const [countdownValue, setCountdownValue] = useState(5);
  const [questionTimeRemaining, setQuestionTimeRemaining] = useState(0);
  const [allStudentsAnswered, setAllStudentsAnswered] = useState(false);
  const [showAnswers, setShowAnswers] = useState(false);
  const [answerRevealCountdown, setAnswerRevealCountdown] = useState(4);
  const [alertModal, setAlertModal] = useState({ isOpen: false, title: "", message: "", type: "info" });
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, title: "", message: "", onConfirm: null });
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [allowSharedDevice, setAllowSharedDevice] = useState(false);
  const [teamScoringMode, setTeamScoringMode] = useState('combined');
  const [randomizeQuestions, setRandomizeQuestions] = useState(false);
  const [randomizeAnswers, setRandomizeAnswers] = useState(false);
  const [startingQuiz, setStartingQuiz] = useState(false);
  const [endingQuiz, setEndingQuiz] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);

  // Defuse Mode states
  const [bombTotalTime, setBombTotalTime] = useState(0);
  const [bombTimeRemaining, setBombTimeRemaining] = useState(0);
  const [bombPenaltyInfo, setBombPenaltyInfo] = useState(null);
  const [bombExploded, setBombExploded] = useState(false);

  const bombTimeRemainingRef = useRef(0);
  const bombTotalTimeRef = useRef(0);

  // Helper with timeout for supabase network calls
  const withTimeout = (promise, ms = 8000) => {
    return Promise.race([
      promise,
      new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Network request timed out. Please check your internet connection.')), ms)
      )
    ]);
  };

  // Ref to hold current question for real-time subscription
  const currentQuestionRef = useRef(null);
  // Ref to hold current session for polling (avoids stale closure)
  const sessionRef = useRef(null);
  const participantsRef = useRef([]);
  const questionsRef = useRef([]);
  const shuffledQuestionsRef = useRef([]);
  const questionTimeRemainingRef = useRef(0);
  const showQuestionResultsRef = useRef(null);
  const loadingResultsRef = useRef(false);
  // Realtime subscription status & answer-burst deduplication tracking
  const realtimeStatusRef = useRef(null);
  const serverUpdatedParticipantsRef = useRef(new Set());
  const appliedAnswerScoreIdsRef = useRef(new Set());
  // Debounce timers for realtime event handlers
  const loadParticipantsTimerRef = useRef(null);
  const pollTimerRef = useRef(null);
  // Quiz-flow timers that must be cleared on unmount so stale callbacks
  // don't write to Supabase after the teacher navigates away.
  const autoAdvanceTimerRef = useRef(null);
  const earlyAdvanceTimerRef = useRef(null);
  const startQuizTimerRef = useRef(null);
  const thinkingTimerRef = useRef(null);

  useEffect(() => {
    if (!sessionId) return;

    let isMounted = true;
    realtimeStatusRef.current = null;
    loadSession();

    const runFallbackSync = async () => {
      if (!isMounted) return;
      if (typeof document !== "undefined" && document.hidden) return;

      const currentSession = sessionRef.current;
      if (!currentSession || currentSession.status === "completed" || currentSession.status === "cancelled") {
        return;
      }

      if (
        currentSession.status === "waiting" ||
        currentSession.status === "question_active" ||
        currentSession.status === "showing_results"
      ) {
        loadParticipants(currentSession);
      }

      const activeQuestion = currentQuestionRef.current;
      if (currentSession.status === "question_active" && activeQuestion) {
        loadLiveAnswers(activeQuestion.id);
      }

      // Defense-in-depth: heal local session state from DB if it diverges.
      try {
        const { data } = await supabase
          .from("quiz_sessions")
          .select("current_question_index, status")
          .eq("id", sessionId)
          .single();
        if (
          isMounted &&
          data &&
          (data.current_question_index !== currentSession.current_question_index ||
            data.status !== currentSession.status)
        ) {
          console.warn("[TeacherControl] Healing local state from DB", {
            local: { cqi: currentSession.current_question_index, status: currentSession.status },
            db: data,
          });
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  current_question_index: data.current_question_index,
                  status: data.status,
                }
              : prev
          );
        }
      } catch (err) {
        console.warn("[TeacherControl] Session heal poll failed:", err.message);
      }
    };

    const scheduleFallbackPoll = (delayOverride = null) => {
      clearTimeout(pollTimerRef.current);
      if (!isMounted) return;
      const delay =
        delayOverride ?? (realtimeStatusRef.current === "SUBSCRIBED" ? 30000 : 5000);
      pollTimerRef.current = setTimeout(async () => {
        if (!isMounted) return;
        await runFallbackSync();
        scheduleFallbackPoll();
      }, delay);
    };

    const cleanup = setupRealtimeSubscriptions((status) => {
      if (!isMounted) return;
      if (status === "SUBSCRIBED") {
        scheduleFallbackPoll(30000);
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        scheduleFallbackPoll(5000);
      }
    });

    scheduleFallbackPoll(5000);

    const handleVisibilityChange = () => {
      if (!isMounted || document.hidden) return;
      if (realtimeStatusRef.current !== "SUBSCRIBED") {
        runFallbackSync();
        scheduleFallbackPoll(5000);
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      isMounted = false;
      realtimeStatusRef.current = null;
      cleanup();
      clearTimeout(pollTimerRef.current);
      clearTimeout(loadParticipantsTimerRef.current);
      clearTimeout(autoAdvanceTimerRef.current);
      clearTimeout(earlyAdvanceTimerRef.current);
      clearTimeout(startQuizTimerRef.current);
      clearTimeout(thinkingTimerRef.current);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [sessionId]);

  // Keep ref in sync with currentQuestion state and reset per-question score dedup sets
  useEffect(() => {
    currentQuestionRef.current = currentQuestion;
    serverUpdatedParticipantsRef.current.clear();
    appliedAnswerScoreIdsRef.current.clear();
  }, [currentQuestion?.id]);

  // Keep sessionRef in sync with session state
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    participantsRef.current = participants;
  }, [participants]);

  useEffect(() => {
    questionsRef.current = questions;
  }, [questions]);

  useEffect(() => {
    shuffledQuestionsRef.current = shuffledQuestions;
  }, [shuffledQuestions]);

  useEffect(() => {
    questionTimeRemainingRef.current = questionTimeRemaining;
  }, [questionTimeRemaining]);

  // Keep bomb refs in sync with state
  useEffect(() => {
    bombTimeRemainingRef.current = bombTimeRemaining;
  }, [bombTimeRemaining]);

  useEffect(() => {
    bombTotalTimeRef.current = bombTotalTime;
  }, [bombTotalTime]);

  const handleBombDetonation = async () => {
    console.warn('[TeacherControl] Bomb detonated! Time reached zero.');
    setBombExploded(true);
    setBombTimeRemaining(0);
    bombTimeRemainingRef.current = 0;
    try {
      await supabase
        .from("quiz_sessions")
        .update({
          status: "completed",
          bomb_time_remaining: 0,
          bomb_exploded: true,
        })
        .eq("id", sessionId);

      setSession((prev) =>
        prev
          ? {
              ...prev,
              status: "completed",
              bomb_time_remaining: 0,
              bomb_exploded: true,
            }
          : prev
      );
    } catch (err) {
      console.error("[TeacherControl] Error updating bomb detonation state:", err);
    }
  };

  // Master Bomb Timer countdown effect for Defuse Mode
  const isBombTimerActive =
    session?.mode === "defuse" &&
    session?.status === "question_active" &&
    !isThinkingTime &&
    !allStudentsAnswered &&
    showAnswers &&
    bombTimeRemaining > 0 &&
    !bombExploded;

  useEffect(() => {
    if (!isBombTimerActive) return;

    const timer = setInterval(() => {
      setBombTimeRemaining((prev) => {
        const next = Math.max(0, prev - 1);
        bombTimeRemainingRef.current = next;
        return next;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isBombTimerActive]);

  useEffect(() => {
    if (
      session?.mode === "defuse" &&
      session?.status === "question_active" &&
      !isThinkingTime &&
      showAnswers &&
      !allStudentsAnswered &&
      !bombExploded &&
      bombTotalTime > 0 &&
      bombTimeRemaining === 0
    ) {
      handleBombDetonation();
    }
  }, [
    session?.mode,
    session?.status,
    isThinkingTime,
    showAnswers,
    allStudentsAnswered,
    bombExploded,
    bombTotalTime,
    bombTimeRemaining,
  ]);

  // Countdown timer effect for quiz start
  const isStartCountdownActive =
    session?.status === "active" && !currentQuestion && countdownValue > 0;

  useEffect(() => {
    if (!isStartCountdownActive) return;

    const timer = setInterval(() => {
      setCountdownValue((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [isStartCountdownActive]);

  // Thinking time countdown effect (Team & Defuse modes: ticks 5s -> 0s before reveal countdown)
  const isThinkingTimerActive =
    session?.status === "question_active" && isThinkingTime && questionTimeRemaining > 0;

  useEffect(() => {
    if (!isThinkingTimerActive) return;

    const timer = setInterval(() => {
      setQuestionTimeRemaining((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [isThinkingTimerActive]);

  // Question timer countdown effect - only starts after answers are revealed
  const isQuestionTimerActive =
    session?.status === "question_active" &&
    !isThinkingTime &&
    questionTimeRemaining > 0 &&
    !allStudentsAnswered &&
    showAnswers;

  useEffect(() => {
    if (!isQuestionTimerActive) return;

    const timer = setInterval(() => {
      setQuestionTimeRemaining((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [isQuestionTimerActive]);

  // Answer reveal countdown effect - show answers after 4 seconds (waits for thinking time to finish)
  const isRevealCountdownActive =
    session?.status === "question_active" &&
    Boolean(currentQuestion) &&
    !isThinkingTime &&
    !showAnswers &&
    answerRevealCountdown > 0;

  useEffect(() => {
    if (!isRevealCountdownActive) return;

    const timer = setInterval(() => {
      setAnswerRevealCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [isRevealCountdownActive]);

  useEffect(() => {
    if (
      session?.status === "question_active" &&
      !isThinkingTime &&
      answerRevealCountdown === 0 &&
      !showAnswers
    ) {
      setShowAnswers(true);
    }
  }, [session?.status, isThinkingTime, answerRevealCountdown, showAnswers]);

  // Check if all students have answered
  useEffect(() => {
    if (session?.status === "question_active" && participants.length > 0) {
      const allAnswered = participants.filter((p) =>
        liveAnswers.some((a) => a.participant_id === p.id)
      ).length === participants.length;

      // Detect transition from all-answered back to not-all-answered
      // (e.g., a late joiner increased participant count mid-question).
      // Cancel the pending 2s early-advance timer so results aren't shown prematurely.
      if (!allAnswered && allStudentsAnswered) {
        if (earlyAdvanceTimerRef.current) {
          console.warn('[TeacherControl] allAnswered flipped to false — cancelling early advance timer');
          clearTimeout(earlyAdvanceTimerRef.current);
          earlyAdvanceTimerRef.current = null;
        }
        if (sessionRef.current?.mode !== 'defuse' && !autoAdvanceTimerRef.current) {
          const remaining = Math.max(1, questionTimeRemainingRef.current || 5);
          const cqi = sessionRef.current?.current_question_index ?? 0;
          autoAdvanceTimerRef.current = setTimeout(() => {
            showQuestionResultsRef.current?.(cqi);
          }, remaining * 1000);
        }
      }

      setAllStudentsAnswered(allAnswered);

      if (allAnswered && !earlyAdvanceTimerRef.current) {
        if (autoAdvanceTimerRef.current) {
          clearTimeout(autoAdvanceTimerRef.current);
          autoAdvanceTimerRef.current = null;
        }
        console.log('[TeacherControl] All students answered! Auto-advancing to results in 2 seconds...');
        earlyAdvanceTimerRef.current = setTimeout(() => {
          earlyAdvanceTimerRef.current = null;
          console.log('[TeacherControl] Auto-advancing to results now');
          const cqi = sessionRef.current?.current_question_index ?? 0;
          showQuestionResultsRef.current?.(cqi);
        }, 2000);
      }
    }
  }, [liveAnswers, participants, session?.status, allStudentsAnswered]);

  const loadSession = async () => {
    try {
      // Load session - avoid .single() due to PostgreSQL 'mode' column conflict
      const { data: sessionData, error: sessionError } = await supabase
        .from("quiz_sessions")
        .select("*")
        .eq("id", sessionId);

      if (sessionError) throw sessionError;

      // Get first result from array
      const session = sessionData && sessionData.length > 0 ? sessionData[0] : null;
      if (!session) {
        throw new Error(t('errors.quizSessionNotFound'));
      }

      setSession(session);
      sessionRef.current = session;

      // Parallelize independent post-session queries: quiz metadata, questions, and participants
      const [quizRes, questionsRes, loadedParticipants] = await Promise.all([
        supabase.from("quizzes").select("*").eq("id", session.quiz_id),
        supabase
          .from("questions")
          .select("*")
          .eq("quiz_id", session.quiz_id)
          .order("order_index", { ascending: true }),
        loadParticipants(session),
      ]);

      if (quizRes.error) throw quizRes.error;
      const quizData = quizRes.data && quizRes.data.length > 0 ? quizRes.data[0] : null;
      if (!quizData) {
        throw new Error(t('errors.quizNotFound'));
      }
      setQuiz(quizData);

      if (questionsRes.error) throw questionsRes.error;
      const questionsData = questionsRes.data;
      setQuestions(questionsData);
      questionsRef.current = questionsData;

      // Check if session already has a question order
      let orderedQuestions = questionsData;
      if (session.question_order) {
        // Use existing order from session
        orderedQuestions = session.question_order
          .map(id => questionsData.find(q => q.id === id))
          .filter(Boolean);
        setShuffledQuestions(orderedQuestions);
        setQuestionOrder(session.question_order);
      } else {
        // Use questions in their original order
        setShuffledQuestions(questionsData);
        setQuestionOrder(questionsData.map(q => q.id));
      }
      shuffledQuestionsRef.current = orderedQuestions;

      // Initialize Defuse Mode timer if applicable
      if (session.mode === "defuse") {
        const total = session.bomb_total_time || calculateTotalQuizTime(questionsData);
        setBombTotalTime(total);
        bombTotalTimeRef.current = total;
        const remaining = session.bomb_time_remaining !== null && session.bomb_time_remaining !== undefined
          ? session.bomb_time_remaining
          : total;
        setBombTimeRemaining(remaining);
        bombTimeRemainingRef.current = remaining;
        if (session.bomb_penalty_info) setBombPenaltyInfo(session.bomb_penalty_info);
        if (session.bomb_exploded) setBombExploded(session.bomb_exploded);
      }

      // Restore screen state when refreshing / reloading mid-session
      let modeAlreadySelected = false;
      try {
        modeAlreadySelected = sessionStorage.getItem(`quizapp_mode_selected_${sessionId}`) === "1";
      } catch {
        // Ignore storage read errors
      }

      let activeQ = null;
      if (session.status === "waiting") {
        if (
          modeAlreadySelected ||
          (session.mode && session.mode !== "classic") ||
          Boolean(session.question_order) ||
          Boolean(session.randomize_answers) ||
          loadedParticipants.length > 0
        ) {
          setSelectedMode(session.mode || "classic");
          setShowModeSelection(false);
        }
      } else {
        setSelectedMode(session.mode || "classic");
        setShowModeSelection(false);

        if (session.status === "question_active" || session.status === "showing_results") {
          const idx = session.current_question_index ?? 0;
          activeQ = orderedQuestions[idx] || null;
          setCurrentQuestion(activeQ);
          currentQuestionRef.current = activeQ;
        }
      }

      // Parallelize remaining independent queries: theme + active question answers/results
      const themePromise = quizData.theme_id
        ? supabase.from("themes").select("*").eq("id", quizData.theme_id)
        : Promise.resolve({ data: null, error: null });

      let answersPromise = Promise.resolve(null);
      if (session.status === "question_active" && activeQ) {
        setShowResults(false);
        setIsThinkingTime(false);
        setShowAnswers(true);
        setAnswerRevealCountdown(0);
        const restoredTimeLimit = activeQ.time_limit || 30;
        setQuestionTimeRemaining(restoredTimeLimit);
        answersPromise = loadLiveAnswers(activeQ.id);

        if (session.mode !== "defuse") {
          clearTimeout(autoAdvanceTimerRef.current);
          autoAdvanceTimerRef.current = setTimeout(() => {
            showQuestionResultsRef.current?.(session.current_question_index ?? 0);
          }, restoredTimeLimit * 1000);
        }
      } else if (session.status === "showing_results" && activeQ) {
        answersPromise = supabase
          .from("quiz_answers")
          .select("*, session_participants(users(name))")
          .eq("session_id", sessionId)
          .eq("question_id", activeQ.id)
          .then(({ data: answers }) => {
            setQuestionResults(answers || []);
            setShowResults(true);
          });
      }

      const [themeRes] = await Promise.all([themePromise, answersPromise]);
      if (!themeRes.error && themeRes.data && themeRes.data.length > 0) {
        setTheme(themeRes.data[0]);
      } else {
        setTheme(null);
      }

      setLoading(false);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  const buildGroupedTeams = (participantsList, currentSession) => {
    const teamMap = {};

    for (const p of participantsList || []) {
      if (p.is_team_entry === true && p.team_id) {
        const teamName = p.teams?.name || p.teams?.team_name || "Unknown Team";
        const teamKey = p.team_id || teamName;
        if (!teamMap[teamKey]) {
          teamMap[teamKey] = { name: teamName, members: [] };
        }
        teamMap[teamKey].members.push(p);
      }
    }

    const scoringMode = currentSession?.team_scoring_mode || "combined";

    return Object.values(teamMap).map(({ name, members }) => {
      const isSharedDeviceTeam = members.some((m) => m.teams?.is_shared_device === true);
      const rosterMembers = members.find(
        (m) => Array.isArray(m.teamMembers) && m.teamMembers.length > 0
      )?.teamMembers;
      const rosterNames = rosterMembers
        ? rosterMembers.map((tm) => tm.users?.name || "Student")
        : members.map((m) => m.users?.name || m.player_name || "Student");

      const memberCount =
        isSharedDeviceTeam && rosterMembers
          ? Math.max(members.length, rosterMembers.length)
          : members.length;

      // Shared device teams replicate the single team score to every teammate row at endQuiz();
      // take the team's score once instead of multiplying by member count.
      const totalScore = isSharedDeviceTeam
        ? Math.max(0, ...members.map((m) => m.score || 0))
        : members.reduce((sum, m) => sum + (m.score || 0), 0);

      const displayScore = isSharedDeviceTeam
        ? totalScore
        : scoringMode === "average" && memberCount > 0
          ? Math.round(totalScore / memberCount)
          : totalScore;

      return {
        name,
        members,
        rosterNames,
        score: displayScore,
        totalScore,      // raw combined score (useful for debugging / reports)
        memberCount,     // so UI can show "(3 members)" context
        scoringMode,     // so components know which label to use
      };
    });
  };

  useEffect(() => {
    if (session?.mode === "team") {
      setTeams(buildGroupedTeams(participants, session));
    }
  }, [participants, session?.mode, session?.team_scoring_mode]);

  const loadParticipants = async (sessionObj = null) => {
    // Guard against React click events being passed directly via onClick={loadParticipants}
    const validSessionObj =
      sessionObj &&
      typeof sessionObj === "object" &&
      "status" in sessionObj &&
      !("nativeEvent" in sessionObj)
        ? sessionObj
        : null;
    // Use passed session object, then ref (avoids stale closure), then state
    const currentSession = validSessionObj || sessionRef.current || session;
    console.log('[TeacherControl] Loading participants for session:', sessionId, 'mode:', currentSession?.mode);
    let { data, error } = await supabase
      .from("session_participants")
      .select("*, users(name, avatar_url), teams(id, name, team_name, is_shared_device)")
      .eq("session_id", sessionId)
      .order("score", { ascending: false });

    if (error) {
      console.error('[TeacherControl] Error loading participants:', error);
      console.error('[TeacherControl] Error details:', {
        message: error.message,
        details: error.details,
        hint: error.hint,
        code: error.code
      });

      // Only fall back to the simplified query on actual schema/relationship errors.
      // Transient network errors ("Failed to fetch", timeouts, etc.) must NOT trigger
      // the fallback (which would cause an N+1 storm of individual team lookups) and
      // must NOT wipe the existing participants list.
      const isSchemaOrRelationError =
        Boolean(error.code && (String(error.code).startsWith('PGRST') || error.code === '42703' || error.code === '42P01')) ||
        /relationship|column|teams/i.test(`${error.message || ''} ${error.details || ''}`);

      if (!isSchemaOrRelationError) {
        console.warn('[TeacherControl] Transient error loading participants — preserving current list');
        return participantsRef.current;
      }

      // Try a simpler query as fallback (in case teams table or is_team_entry column doesn't exist)
      console.log('[TeacherControl] Attempting fallback query without teams...');
      const fallbackResult = await supabase
        .from("session_participants")
        .select("*, users(name, avatar_url)")
        .eq("session_id", sessionId)
        .order("score", { ascending: false });

      if (fallbackResult.error) {
        console.error('[TeacherControl] Fallback query also failed:', fallbackResult.error);
        return participantsRef.current;
      } else {
        console.log('[TeacherControl] Fallback query succeeded!');
        data = fallbackResult.data;
        error = null;
      }
    }

    console.log('[TeacherControl] Loaded participants:', data?.length || 0);

    // Batch-fetch all team members (and any missing team metadata) instead of N+1
    const teamEntries = (data || []).filter(p => p.is_team_entry === true && p.team_id);
    let teamMembersMap = {};
    let fallbackTeamsMap = {};

    if (teamEntries.length > 0) {
      const teamIds = [...new Set(teamEntries.map(p => p.team_id))];
      const missingTeamIds = [...new Set(teamEntries.filter(p => !p.teams).map(p => p.team_id))];

      const [membersRes, missingTeamsRes] = await Promise.all([
        supabase
          .from("team_members")
          .select("team_id, student_id, users(name)")
          .in("team_id", teamIds),
        missingTeamIds.length > 0
          ? supabase
              .from("teams")
              .select("id, name, team_name, is_shared_device")
              .in("id", missingTeamIds)
          : Promise.resolve({ data: null }),
      ]);

      if (membersRes.data) {
        for (const m of membersRes.data) {
          if (!teamMembersMap[m.team_id]) teamMembersMap[m.team_id] = [];
          teamMembersMap[m.team_id].push(m);
        }
      }

      if (missingTeamsRes.data) {
        for (const tm of missingTeamsRes.data) {
          fallbackTeamsMap[tm.id] = tm;
        }
      }
    }

    const participantsWithTeams = (data || []).map(p => {
      if (p.is_team_entry === true && p.team_id) {
        return {
          ...p,
          teams: p.teams || fallbackTeamsMap[p.team_id] || null,
          ...(teamMembersMap[p.team_id] ? { teamMembers: teamMembersMap[p.team_id] } : {}),
        };
      }
      return p;
    });

    setParticipants(participantsWithTeams);
    participantsRef.current = participantsWithTeams;

    // Group by teams if in team mode
    if (currentSession?.mode === "team") {
      setTeams(buildGroupedTeams(participantsWithTeams, currentSession));
    }

    return participantsWithTeams;
  };

  const loadLiveAnswers = async (questionId) => {
    if (!questionId) return;

    const { data, error } = await supabase
      .from("quiz_answers")
      .select("*")
      .eq("session_id", sessionId)
      .eq("question_id", questionId);

    if (!error) {
      setLiveAnswers(data || []);
    } else {
      console.error('[TeacherControl] Error loading live answers:', error);
    }
  };

  const setupRealtimeSubscriptions = (onStatusChange) => {
    const channel = supabase
      .channel(`teacher-session-${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_participants",
          filter: `session_id=eq.${sessionId}`,
        },
        (payload) => {
          console.log('[TeacherControl] Participant change:', payload.eventType);

          if (payload.eventType === "UPDATE" && payload.new) {
            const updatedRow = payload.new;
            const existing = participantsRef.current.find((p) => p.id === updatedRow.id);
            if (
              existing &&
              existing.team_id === updatedRow.team_id &&
              existing.is_team_entry === updatedRow.is_team_entry
            ) {
              serverUpdatedParticipantsRef.current.add(updatedRow.id);
              setParticipants((prev) => {
                const next = prev
                  .map((p) => (p.id === updatedRow.id ? { ...p, ...updatedRow } : p))
                  .sort((a, b) => (b.score || 0) - (a.score || 0));
                participantsRef.current = next;
                return next;
              });
              return;
            }
          }

          if (payload.eventType === "DELETE" && payload.old?.id) {
            const deletedId = payload.old.id;
            if (participantsRef.current.some((p) => p.id === deletedId)) {
              setParticipants((prev) => {
                const next = prev.filter((p) => p.id !== deletedId);
                participantsRef.current = next;
                return next;
              });
              return;
            }
          }

          clearTimeout(loadParticipantsTimerRef.current);
          loadParticipantsTimerRef.current = setTimeout(() => loadParticipants(), 500);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "quiz_answers",
          filter: `session_id=eq.${sessionId}`,
        },
        (payload) => {
          const newAnswer = payload.new;
          if (!newAnswer) return;

          console.log('[TeacherControl] New answer for question:', newAnswer.question_id);

          const activeQuestion = currentQuestionRef.current;
          if (activeQuestion && newAnswer.question_id === activeQuestion.id) {
            setLiveAnswers((prev) => {
              const duplicate = prev.some(
                (a) =>
                  (newAnswer.id && a.id === newAnswer.id) ||
                  (a.participant_id === newAnswer.participant_id &&
                    a.question_id === newAnswer.question_id)
              );
              if (duplicate) return prev;
              return [...prev, newAnswer];
            });
          }

          // Merge participant score optimistically if participant is known;
          // otherwise debounce a participant sync for late joiners.
          const matchingParticipant = participantsRef.current.find(
            (p) => p.id === newAnswer.participant_id
          );

          if (!matchingParticipant) {
            clearTimeout(loadParticipantsTimerRef.current);
            loadParticipantsTimerRef.current = setTimeout(() => loadParticipants(), 500);
          } else {
            const dedupKey =
              newAnswer.id || `${newAnswer.participant_id}:${newAnswer.question_id}`;
            const pointsEarned = Number(newAnswer.points_earned || 0);
            if (
              pointsEarned > 0 &&
              !serverUpdatedParticipantsRef.current.has(newAnswer.participant_id) &&
              !appliedAnswerScoreIdsRef.current.has(dedupKey)
            ) {
              appliedAnswerScoreIdsRef.current.add(dedupKey);
              setParticipants((prev) => {
                const next = prev
                  .map((p) =>
                    p.id === newAnswer.participant_id
                      ? { ...p, score: (p.score || 0) + pointsEarned }
                      : p
                  )
                  .sort((a, b) => (b.score || 0) - (a.score || 0));
                participantsRef.current = next;
                return next;
              });
            }
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "quiz_sessions",
          filter: `id=eq.${sessionId}`,
        },
        (payload) => {
          console.log('[TeacherControl] Session state updated via realtime:', payload.new?.status, 'cqi:', payload.new?.current_question_index);
          if (payload.new) {
            setSession(prev => prev ? {
              ...prev,
              current_question_index: payload.new.current_question_index,
              status: payload.new.status,
              bomb_total_time: payload.new.bomb_total_time,
              bomb_time_remaining: payload.new.bomb_time_remaining,
              bomb_penalty_info: payload.new.bomb_penalty_info,
              bomb_exploded: payload.new.bomb_exploded,
            } : prev);

            if (payload.new.bomb_time_remaining !== undefined && payload.new.bomb_time_remaining !== null) {
              setBombTimeRemaining(payload.new.bomb_time_remaining);
              bombTimeRemainingRef.current = payload.new.bomb_time_remaining;
            }
            if (payload.new.bomb_total_time) {
              setBombTotalTime(payload.new.bomb_total_time);
              bombTotalTimeRef.current = payload.new.bomb_total_time;
            }
            if (payload.new.bomb_penalty_info) setBombPenaltyInfo(payload.new.bomb_penalty_info);
            if (payload.new.bomb_exploded !== undefined) setBombExploded(payload.new.bomb_exploded);
          }
        }
      )
      .subscribe((status) => {
        realtimeStatusRef.current = status;
        onStatusChange?.(status);
        if (status === 'CHANNEL_ERROR') {
          console.error('[TeacherControl] Error subscribing to session realtime channel');
        }
      });

    return () => {
      realtimeStatusRef.current = null;
      supabase.removeChannel(channel);
    };
  };

  const selectMode = async (mode) => {
    try {
      console.log('[TeacherControl] Selecting mode:', mode, 'for session:', sessionId);

      const updateData = { mode: mode };
      if (mode === "team") {
        updateData.allow_shared_device = allowSharedDevice;
        updateData.team_scoring_mode = teamScoringMode;
      } else if (mode === "defuse") {
        const total = calculateTotalQuizTime(questions);
        updateData.bomb_total_time = total;
        updateData.bomb_time_remaining = total;
        updateData.bomb_penalty_info = null;
        updateData.bomb_exploded = false;
        setBombTotalTime(total);
        setBombTimeRemaining(total);
        setBombPenaltyInfo(null);
        setBombExploded(false);
        bombTotalTimeRef.current = total;
        bombTimeRemainingRef.current = total;
      }

      // Apply randomization settings
      if (randomizeQuestions) {
        const shuffled = shuffleArray(questions);
        const newOrder = shuffled.map(q => q.id);
        updateData.question_order = newOrder;
        setShuffledQuestions(shuffled);
        setQuestionOrder(newOrder);
      }

      if (randomizeAnswers) {
        updateData.randomize_answers = true;
      }

      const { data, error } = await supabase
        .from("quiz_sessions")
        .update(updateData)
        .eq("id", sessionId)
        .select();

      console.log('[TeacherControl] Mode update result:', { data, error });

      if (error) {
        console.error('[TeacherControl] Error updating mode:', error);
        setAlertModal({
          isOpen: true,
          title: t('common.error'),
          message: t('teacher.errorSettingMode') + ': ' + error.message,
          type: "error"
        });
        return;
      }

      console.log('[TeacherControl] Mode updated successfully to:', mode);
      try {
        sessionStorage.setItem(`quizapp_mode_selected_${sessionId}`, "1");
      } catch {
        // Ignore storage write errors
      }
      setSelectedMode(mode);
      setShowModeSelection(false);

      // Create updated session object (functional updater avoids stale closure)
      const updatedFields = {
        mode,
        team_scoring_mode: teamScoringMode,
        allow_shared_device: allowSharedDevice,
        ...(mode === "defuse" && {
          bomb_total_time: updateData.bomb_total_time,
          bomb_time_remaining: updateData.bomb_time_remaining,
          bomb_penalty_info: null,
          bomb_exploded: false,
        }),
        ...(randomizeQuestions && { question_order: updateData.question_order }),
        ...(randomizeAnswers && { randomize_answers: true }),
      };
      setSession(prev => prev ? { ...prev, ...updatedFields } : prev);
      // Keep a local reference for the immediate loadParticipants call below
      const updatedSession = { ...(sessionRef.current || session), ...updatedFields };
      sessionRef.current = updatedSession;

      // Immediately reload participants with the new mode
      await loadParticipants(updatedSession);
    } catch (err) {
      console.error('[TeacherControl] Exception in selectMode:', err);
      setAlertModal({ isOpen: true, title: t('common.error'), message: t('teacher.errorSettingMode') + ': ' + err.message, type: "error" });
    }
  };

  const startQuiz = async () => {
    if (startingQuiz) return;
    setStartingQuiz(true);
    try {
      console.log('[startQuiz] Starting quiz, sessionId:', sessionId);
      console.log('[startQuiz] Current session state:', session);

      // First, verify the session exists and check permissions
      const { data: existingSession, error: checkError } = await supabase
        .from("quiz_sessions")
        .select("*")
        .eq("id", sessionId)
        .single();

      console.log('[startQuiz] Existing session check:', { existingSession, checkError });

      if (checkError) {
        console.error('[startQuiz] Failed to fetch session:', checkError);
        setAlertModal({
          isOpen: true,
          title: t('errors.errorStartingQuiz'),
          message: `${t('teacher.cannotAccessSession')}: ${checkError.message}`,
          type: "error"
        });
        return;
      }

      // Now try to update with question order if not already set
      const updateData = { status: "active" };

      if (session?.mode === "defuse") {
        const total = bombTotalTimeRef.current || calculateTotalQuizTime(questions);
        updateData.bomb_total_time = total;
        updateData.bomb_time_remaining = total;
        updateData.bomb_exploded = false;
        setBombTotalTime(total);
        setBombTimeRemaining(total);
        bombTotalTimeRef.current = total;
        bombTimeRemainingRef.current = total;
      }

      // Only set question_order if it hasn't been set yet
      if (!session.question_order && questionOrder) {
        updateData.question_order = questionOrder;
      }

      const { data, error } = await supabase
        .from("quiz_sessions")
        .update(updateData)
        .eq("id", sessionId)
        .select();

      console.log('[startQuiz] Update result:', { data, error });

      if (error) {
        console.error('[startQuiz] Update error:', error);
        setAlertModal({
          isOpen: true,
          title: t('errors.errorStartingQuiz'),
          message: `${t('teacher.failedToStartQuiz')}: ${error.message}\n\n${t('teacher.details')}: ${JSON.stringify(error, null, 2)}`,
          type: "error"
        });
        return;
      }

      console.log('[startQuiz] Quiz started successfully');
      setSession(prev => prev ? { ...prev, status: "active", question_order: questionOrder } : prev);
      setCountdownValue(5); // Reset countdown to 5

      // Wait 5 seconds before showing first question
      clearTimeout(startQuizTimerRef.current);
      startQuizTimerRef.current = setTimeout(() => {
        showQuestion(0);
      }, 5000);
    } catch (err) {
      console.error('[startQuiz] Unexpected error:', err);
      setAlertModal({ isOpen: true, title: t('common.error'), message: t('errors.errorStartingQuiz') + ': ' + err.message, type: "error" });
    } finally {
      setStartingQuiz(false);
    }
  };

  const shuffleArray = (array) => {
    const newArray = [...array];
    for (let i = newArray.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [newArray[i], newArray[j]] = [newArray[j], newArray[i]];
    }
    return newArray;
  };

  const showQuestion = async (questionIndex) => {
    const questionsToUse =
      shuffledQuestionsRef.current.length > 0 ? shuffledQuestionsRef.current : questionsRef.current;

    if (questionIndex >= questionsToUse.length) {
      await endQuiz();
      return;
    }

    // Guard: don't re-enter the same question if it's already active (prevents stuck-loop)
    const guardSession = sessionRef.current;
    if (guardSession?.status === 'question_active' && guardSession?.current_question_index === questionIndex) {
      console.warn('[TeacherControl] showQuestion re-entry blocked — question already active', { questionIndex });
      return;
    }

    if (isTransitioning) return;
    setIsTransitioning(true);

    try {
      const question = questionsToUse[questionIndex];
      const activeMode = sessionRef.current?.mode || session?.mode;

      // Update database with current question with a timeout
      const { error: updateError } = await withTimeout(
        supabase
          .from("quiz_sessions")
          .update({
            current_question_index: questionIndex,
            status: "question_active",
          })
          .eq("id", sessionId)
      );

      if (updateError) throw updateError;

      // Clear any existing auto-advance timers
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      if (earlyAdvanceTimerRef.current) {
        clearTimeout(earlyAdvanceTimerRef.current);
        earlyAdvanceTimerRef.current = null;
      }

      setCurrentQuestion(question);
      currentQuestionRef.current = question;
      setShowResults(false);
      setLiveAnswers([]); // Reset live answers for new question
      setAllStudentsAnswered(false); // Reset for new question

      // Reset answer reveal state for new question
      setShowAnswers(false);
      setAnswerRevealCountdown(4);

      const startActualTimer = () => {
        setIsThinkingTime(false);
        setQuestionTimeRemaining(question.time_limit);

        // Auto-advance after time limit + 4 seconds for answer reveal (classic/team only)
        if ((sessionRef.current?.mode || activeMode) !== 'defuse') {
          clearTimeout(autoAdvanceTimerRef.current);
          autoAdvanceTimerRef.current = setTimeout(() => {
            showQuestionResultsRef.current?.(questionIndex);
          }, (question.time_limit + 4) * 1000);
        }
      };

      if (activeMode === 'team' || activeMode === 'defuse') {
        // Team Mode & Defuse Mode: 5 second thinking time + 4 second answer reveal
        setIsThinkingTime(true);
        setQuestionTimeRemaining(5);

        // Update session state immediately (functional updater avoids stale closure)
        setSession(prev => prev ? {
          ...prev,
          current_question_index: questionIndex,
          status: "question_active",
        } : prev);
        if (sessionRef.current) {
          sessionRef.current = {
            ...sessionRef.current,
            current_question_index: questionIndex,
            status: "question_active",
          };
        }

        // Load answers
        await loadLiveAnswers(question.id);

        // Wait 5 seconds then start actual timer (4-second answer reveal happens via effect)
        clearTimeout(thinkingTimerRef.current);
        thinkingTimerRef.current = setTimeout(() => {
          startActualTimer();
        }, 5000);
      } else {
        // Classic Mode: Start with 4-second answer reveal delay (handled by effect)
        setIsThinkingTime(false);
        setSession(prev => prev ? {
          ...prev,
          current_question_index: questionIndex,
          status: "question_active",
        } : prev);
        if (sessionRef.current) {
          sessionRef.current = {
            ...sessionRef.current,
            current_question_index: questionIndex,
            status: "question_active",
          };
        }

        await loadLiveAnswers(question.id);
        startActualTimer();
      }
    } catch (err) {
      setAlertModal({ isOpen: true, title: t('common.error'), message: t('teacher.errorShowingQuestion') + ': ' + err.message, type: "error" });
    } finally {
      setIsTransitioning(false);
    }
  };

  const handleShowResults = () => {
    proceedToResults();
  };

  const proceedToResults = () => {
    // Cancel auto-advance timers
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    if (earlyAdvanceTimerRef.current) {
      clearTimeout(earlyAdvanceTimerRef.current);
      earlyAdvanceTimerRef.current = null;
    }
    // Use ref to avoid stale closure
    const cqi = sessionRef.current?.current_question_index ?? session?.current_question_index ?? 0;
    showQuestionResults(cqi);
  };

  const retryWithBackoff = async (fn, { attempts = 3, baseDelayMs = 1000 } = {}) => {
    let lastError;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        return await fn();
      } catch (err) {
        lastError = err;
        if (attempt < attempts) {
          console.warn(`[TeacherControl] Attempt ${attempt}/${attempts} failed, retrying in ${baseDelayMs * attempt}ms:`, err?.message || err);
          await new Promise((resolve) => setTimeout(resolve, baseDelayMs * attempt));
        }
      }
    }
    throw lastError;
  };

  const showQuestionResults = async (questionIndex) => {
    if (loadingResultsRef.current) return;
    loadingResultsRef.current = true;
    try {
      // Guard: bail out if this call corresponds to a stale timer firing after
      // the teacher already advanced past this question (the core crash fix).
      const currentSession = sessionRef.current;
      if (!currentSession) return;
      if (currentSession.current_question_index !== questionIndex) {
        console.warn('[TeacherControl] Stale showQuestionResults ignored', {
          timerIndex: questionIndex,
          sessionIndex: currentSession.current_question_index,
        });
        return;
      }

      const questionsToUse =
        shuffledQuestionsRef.current.length > 0 ? shuffledQuestionsRef.current : questionsRef.current;
      const targetQuestion = questionsToUse[questionIndex];
      if (!targetQuestion) {
        console.warn('[TeacherControl] Question not found at index for results:', questionIndex);
        return;
      }

      // Get all answers for this question (with timeout + retry for transient network blips)
      const answers = await retryWithBackoff(async () => {
        const { data, error } = await withTimeout(
          supabase
            .from("quiz_answers")
            .select("*, session_participants(users(name))")
            .eq("session_id", sessionId)
            .eq("question_id", targetQuestion.id),
          8000
        );
        if (error) throw error;
        return data || [];
      });

      // Re-check session state after async fetch in case teacher cancelled or advanced
      const latestSession = sessionRef.current;
      if (
        !latestSession ||
        latestSession.current_question_index !== questionIndex ||
        latestSession.status === 'cancelled' ||
        latestSession.status === 'completed'
      ) {
        return;
      }

      // Prepare session update payload
      const updatePayload = { status: "showing_results" };

      if (latestSession.mode === "defuse") {
        const currentParticipants = participantsRef.current;
        const totalTakers = currentParticipants.length > 0 ? currentParticipants.length : answers.length;
        const incorrectCount = answers.filter((a) => !a.is_correct).length;
        const totalTime = bombTotalTimeRef.current || calculateTotalQuizTime(questionsRef.current);
        const penalty = calculateDefusePenalty(totalTakers, incorrectCount, totalTime);
        const currentRemaining = bombTimeRemainingRef.current;
        const updatedRemaining = Math.max(0, currentRemaining - penalty.deductionSeconds);

        setBombPenaltyInfo(penalty);
        setBombTimeRemaining(updatedRemaining);
        bombTimeRemainingRef.current = updatedRemaining;

        updatePayload.bomb_time_remaining = updatedRemaining;
        updatePayload.bomb_penalty_info = penalty;

        if (updatedRemaining <= 0) {
          updatePayload.status = "completed";
          updatePayload.bomb_exploded = true;
          setBombExploded(true);
        }
      }

      // Update session status and penalty info in database (with timeout + retry + error check)
      await retryWithBackoff(async () => {
        const { error: updateError } = await withTimeout(
          supabase
            .from("quiz_sessions")
            .update(updatePayload)
            .eq("id", sessionId),
          8000
        );
        if (updateError) throw updateError;
      });

      setQuestionResults(answers);
      setShowResults(true);
      setSession(prev => prev ? { ...prev, ...updatePayload } : prev);
    } catch (err) {
      setAlertModal({ isOpen: true, title: t('common.error'), message: t('teacher.errorLoadingResults') + ': ' + err.message, type: "error" });
    } finally {
      loadingResultsRef.current = false;
    }
  };

  showQuestionResultsRef.current = showQuestionResults;

  const nextQuestion = async () => {
    // Re-read current_question_index from DB to avoid stale-closure drift
    try {
      const { data } = await supabase
        .from('quiz_sessions')
        .select('current_question_index')
        .eq('id', sessionId)
        .single();
      const cqi = data?.current_question_index ?? sessionRef.current?.current_question_index ?? 0;
      showQuestion(cqi + 1);
    } catch (err) {
      // Fallback to ref if DB read fails
      const cqi = sessionRef.current?.current_question_index ?? 0;
      showQuestion(cqi + 1);
    }
  };

  const endQuiz = async (status = "completed") => {
    if (endingQuiz) return;
    setEndingQuiz(true);
    try {
      await supabase
        .from("quiz_sessions")
        .update({ status: status })
        .eq("id", sessionId);

      // Handle shared device mode - attribute results to all team members
      if ((sessionRef.current?.mode || session?.mode) === 'team') {
        try {
          console.log('[TeacherControl] Checking for shared device teams...');

          // Get all team participants with their team info
          const { data: teamParticipants, error: fetchError } = await supabase
            .from("session_participants")
            .select(`
              id,
              score,
              user_id,
              team_id,
              teams!inner(id, is_shared_device)
            `)
            .eq("session_id", sessionId)
            .eq("is_team_entry", true);

          if (fetchError) {
            console.warn('[TeacherControl] Error fetching team participants:', fetchError);
          } else if (teamParticipants) {
            const sharedParticipants = teamParticipants.filter(
              (p) => p.teams?.is_shared_device && p.team_id
            );

            if (sharedParticipants.length > 0) {
              const sharedTeamIds = [...new Set(sharedParticipants.map((p) => p.team_id))];
              const { data: allTeamMembers, error: membersError } = await supabase
                .from("team_members")
                .select("team_id, student_id")
                .in("team_id", sharedTeamIds);

              if (membersError) {
                console.warn('[TeacherControl] Error fetching team members:', membersError);
              } else if (allTeamMembers && allTeamMembers.length > 0) {
                const membersByTeam = new Map();
                for (const member of allTeamMembers) {
                  if (!membersByTeam.has(member.team_id)) {
                    membersByTeam.set(member.team_id, []);
                  }
                  membersByTeam.get(member.team_id).push(member.student_id);
                }

                const upsertRowsByUserId = new Map();
                for (const participant of sharedParticipants) {
                  const memberIds = membersByTeam.get(participant.team_id) || [];
                  for (const studentId of memberIds) {
                    if (studentId === participant.user_id) continue;
                    upsertRowsByUserId.set(studentId, {
                      session_id: sessionId,
                      user_id: studentId,
                      team_id: participant.team_id,
                      is_team_entry: true,
                      score: participant.score,
                    });
                  }
                }

                const upsertRows = Array.from(upsertRowsByUserId.values());
                if (upsertRows.length > 0) {
                  const { error: upsertError } = await supabase
                    .from("session_participants")
                    .upsert(upsertRows, {
                      onConflict: 'session_id,user_id'
                    });

                  if (upsertError) {
                    console.warn('[TeacherControl] Error attributing scores to team members:', upsertError);
                  }
                }
              }
            }
          }
        } catch (attrError) {
          console.warn('[TeacherControl] Shared device attribution failed:', attrError);
          // Not critical, continue with cleanup
        }

        // Cleanup teams - removes student memberships so teams don't persist
        try {
          console.log('[TeacherControl] Triggering team cleanup for session:', sessionId);
          await supabase.rpc('cleanup_session_teams', { p_session_id: sessionId });
          console.log('[TeacherControl] Team cleanup executed');
        } catch (cleanupError) {
          console.warn('[TeacherControl] Team cleanup failed (function might be missing):', cleanupError);
          // Not critical for ending the quiz, so we continue
        }
      }

      setSession(prev => prev ? { ...prev, status: status } : prev);
    } catch (err) {
      setAlertModal({ isOpen: true, title: "Error", message: "Error ending quiz: " + err.message, type: "error" });
    } finally {
      setEndingQuiz(false);
    }
  };

  const closeSession = (onComplete) => {
    setConfirmModal({
      isOpen: true,
      title: "End Session",
      message: "Are you sure you want to end this session? This will cancel the quiz for all students.",
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        await endQuiz("cancelled");
        if (onComplete) onComplete();
      }
    });
  };

  const getBackgroundConfig = () => {
    if (theme?.background_image_url) {
      return {
        style: {
          backgroundImage: `url(${theme.background_image_url})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        },
        overlay: true,
      };
    }

    if (theme && (theme.primary_color || theme.secondary_color)) {
      const primary = theme.primary_color || "#7C3AED";
      const secondary = theme.secondary_color || primary;
      return {
        style: {
          background: `linear-gradient(135deg, ${primary}, ${secondary})`,
        },
        overlay: false,
      };
    }

    if (quiz?.background_image_url) {
      return {
        style: {
          backgroundImage: `url(${quiz.background_image_url})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        },
        overlay: true,
      };
    }

    return {
      style: {
        background: "linear-gradient(135deg, #7C3AED, #2563EB)",
      },
      overlay: false,
    };
  };

  const backgroundConfig = useMemo(getBackgroundConfig, [theme, quiz]);

  // Reload session from DB — recovery mechanism when local state is corrupt
  const reloadSession = async () => {
    setLoading(true);
    setError(null);
    await loadSession();
  };

  return {
    // Session state
    session, quiz, questions, shuffledQuestions, participants, teams,
    theme, currentQuestion, questionOrder, showResults, questionResults,
    liveAnswers, loading, error, showModeSelection, selectedMode,
    isThinkingTime, countdownValue, questionTimeRemaining,
    allStudentsAnswered, showAnswers, answerRevealCountdown,
    alertModal, confirmModal, showAssignModal,
    allowSharedDevice, teamScoringMode, randomizeQuestions, randomizeAnswers,
    startingQuiz, endingQuiz, backgroundConfig,
    bombTotalTime, bombTimeRemaining, bombPenaltyInfo, bombExploded,

    // Setters needed by UI
    setAlertModal, setConfirmModal, setShowAssignModal,
    setAllowSharedDevice, setTeamScoringMode, setRandomizeQuestions, setRandomizeAnswers,

    // Actions
    selectMode, startQuiz, showQuestion, handleShowResults,
    nextQuestion, endQuiz, closeSession, loadParticipants, reloadSession,
  };
}
