import { useState, useEffect, useRef, useMemo } from "react";
import { buildAnswerShuffleMap } from "../../utils/answerShuffle";
import { useTranslation } from "react-i18next";
import { supabase } from "../../supabaseClient";
import { Trophy, Clock, Heart, Spade, Diamond, Club, Flame, AlertTriangle, Users, Copy, ArrowLeft } from "lucide-react";
import { leaveTeamAndSession } from "../../utils/teamCleanup";
import AlertModal from "../common/AlertModal";
import ConfirmModal from "../common/ConfirmModal";
import AutoPlayVideo from "../common/AutoPlayVideo";
import BombDevice from "../common/BombDevice";
import ExplosionAnimation from "../common/ExplosionAnimation";
import CrisisScreen from "../common/CrisisScreen";
import { calculateTotalQuizTime, formatBombTime } from "../../utils/defuseMode";
import { clearActiveSession } from "../../utils/sessionPersistence";
import {
  DEFAULT_THEME_GRADIENT,
  DEFAULT_THEME_PRIMARY,
  DEFAULT_THEME_TEXT_COLOR,
  TRACK_RING_BG,
  TRACK_RING_WARNING,
} from "../../theme/themeDefaults";

export default function StudentQuiz({ sessionId, appState, setView }) {
  const { t } = useTranslation();
  const [session, setSession] = useState(null);
  const [quiz, setQuiz] = useState(null);
  const [theme, setTheme] = useState(null);
  const [participant, setParticipant] = useState(null);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [questions, setQuestions] = useState([]);
  const questionsRef = useRef([]);
  const sessionRef = useRef(null);
  const realtimeStatusRef = useRef(null);
  const currentQuestionIndexRef = useRef(null);
  const pollTimerRef = useRef(null);
  const submittingRef = useRef(false);
  const hasCheckedInitialRejoinAnswerRef = useRef(false);
  const teamMetaRef = useRef(null);
  const fetchTeamInfoRef = useRef(null);
  const [selectedOption, setSelectedOption] = useState(null);
  const [hasAnswered, setHasAnswered] = useState(false);
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showCorrectAnswer, setShowCorrectAnswer] = useState(false);
  const [wasCorrect, setWasCorrect] = useState(false);
  const [pointsEarned, setPointsEarned] = useState(0);
  const [countdown, setCountdown] = useState(5);
  const [showCountdown, setShowCountdown] = useState(false);
  const [isThinkingTime, setIsThinkingTime] = useState(false);
  const [thinkingCountdown, setThinkingCountdown] = useState(5);
  const [showAnswers, setShowAnswers] = useState(false);
  const [answerRevealCountdown, setAnswerRevealCountdown] = useState(4);
  const [alertModal, setAlertModal] = useState({ isOpen: false, title: "", message: "", type: "info" });
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, title: "", message: "", onConfirm: null });
  const [correctAnswers, setCorrectAnswers] = useState(null);

  // Team Mode waiting room states
  const [teamInfo, setTeamInfo] = useState(null);
  const [leavingTeam, setLeavingTeam] = useState(false);

  // Defuse Mode states
  const [bombTimeRemaining, setBombTimeRemaining] = useState(0);
  const [bombTotalTime, setBombTotalTime] = useState(0);
  const [exploded, setExploded] = useState(false);
  const [showExplosionAnim, setShowExplosionAnim] = useState(false);

  const isDefuseMode = session?.mode === "defuse";

  useEffect(() => {
    if (sessionId && appState.currentUser?.id) {
      joinSession();
    }
  }, [sessionId, appState.currentUser?.id]);

  // Synchronize current question whenever session status, question index, or questions list changes
  // This centralizes the logic and makes it robust against race conditions
  useEffect(() => {
    if (!session || questions.length === 0 || loading) return;

    console.log('[StudentQuiz] Syncing state with session status:', session.status);

    if (session.status === "active") {
      // Only show "active" countdown if we're at the very beginning
      if (!showCountdown && session.current_question_index === 0 && !currentQuestion) {
        console.log('[StudentQuiz] Transitioning to ACTIVE (countdown)');
        setShowCountdown(true);
        setCountdown(5);
      }
    } else if (session.status === "question_active") {
      const questionData = questions[session.current_question_index];
      if (questionData) {
        // Only trigger new question logic if it's actually a different question
        if (!currentQuestion || currentQuestion.id !== questionData.id) {
          console.log('[StudentQuiz] Transitioning to QUESTION_ACTIVE:', questionData.id);
          setShowCountdown(false);
          setCurrentQuestion(questionData);
          setTimeRemaining(questionData.time_limit);
          setHasAnswered(false);
          submittingRef.current = false;
          setSelectedOption(null);
          setShowCorrectAnswer(false);
          setWasCorrect(false);
          setPointsEarned(0);
          const needsThinkingTime = session.mode === "team" || session.mode === "defuse";
          setIsThinkingTime(needsThinkingTime);
          setThinkingCountdown(needsThinkingTime ? 5 : 0);
          setShowAnswers(false);
          setAnswerRevealCountdown(4);
        }
      } else {
        console.error('[StudentQuiz] Question not found at index:', session.current_question_index);
      }
    } else if (session.status === "showing_results") {
      const questionData = questions[session.current_question_index];
      if (questionData && (!currentQuestion || currentQuestion.id !== questionData.id)) {
        setCurrentQuestion(questionData);
      }
      if (!showCorrectAnswer) {
        console.log('[StudentQuiz] Transitioning to SHOWING_RESULTS');
        setShowCorrectAnswer(true);
      }
    } else if (session.status === "completed") {
      console.log('[StudentQuiz] Transitioning to COMPLETED');
      clearActiveSession();
      // Fetch correct answer count from DB (robust against refreshes/reconnections)
      if (participant?.id) {
        supabase
          .from("quiz_answers")
          .select("id", { count: "exact" })
          .eq("session_id", session.id)
          .eq("participant_id", participant.id)
          .eq("is_correct", true)
          .then(({ count }) => setCorrectAnswers(count ?? 0));
      }
    } else if (session.status === "cancelled") {
      console.log('[StudentQuiz] Transitioning to CANCELLED');
      clearActiveSession();
      setShowCountdown(false);
    }
  }, [session?.status, session?.current_question_index, session?.id, session?.mode, questions, loading]);

  // Effect to check if user already answered the current question (initial rejoin/mount only)
  useEffect(() => {
    if (!currentQuestion || !participant) return;
    if (hasCheckedInitialRejoinAnswerRef.current) return;

    let cancelled = false;
    const checkExistingAnswer = async () => {
      console.log('[StudentQuiz] Checking for existing answer on initial rejoin for question:', currentQuestion.id);
      try {
        const { data: existingAnswer } = await supabase
          .from("quiz_answers")
          .select("*")
          .eq("session_id", sessionId)
          .eq("participant_id", participant.id)
          .eq("question_id", currentQuestion.id)
          .maybeSingle();

        if (cancelled) return;
        hasCheckedInitialRejoinAnswerRef.current = true;

        if (existingAnswer) {
          console.log('[StudentQuiz] Reconnecting: Restoring previous answer:', existingAnswer);
          setHasAnswered(true);

          // If answers are randomized, convert original index to shuffled display index
          let displayIndex = existingAnswer.selected_option_index;
          if (session?.randomize_answers && currentQuestion) {
            const { shuffledToOriginal } = buildAnswerShuffleMap(currentQuestion.options, sessionId, currentQuestion.id);
            displayIndex = shuffledToOriginal.indexOf(existingAnswer.selected_option_index);
          }
          setSelectedOption(displayIndex);
          setWasCorrect(existingAnswer.is_correct);
          setPointsEarned(existingAnswer.points_earned ?? currentQuestion.points ?? 0);
          // If we've already answered, skip the visual reveal delays
          setIsThinkingTime(false);
          setThinkingCountdown(0);
          setShowAnswers(true);
          setAnswerRevealCountdown(0);
        }
      } catch (err) {
        if (!cancelled) {
          hasCheckedInitialRejoinAnswerRef.current = true;
        }
        console.error('[StudentQuiz] Error checking existing answer:', err);
      }
    };

    checkExistingAnswer();
    return () => {
      cancelled = true;
    };
  }, [currentQuestion?.id, participant?.id, sessionId]);

  const patchQuestionCorrectOption = (questionId, correctIdx) => {
    if (typeof correctIdx !== "number") return;
    const applyPatch = (q) => {
      if (!q || q.id !== questionId || !Array.isArray(q.options)) return q;
      if (q.options[correctIdx]?.is_correct === true) return q;
      return {
        ...q,
        options: q.options.map((opt, idx) =>
          idx === correctIdx ? { ...opt, is_correct: true } : opt
        ),
      };
    };
    setQuestions((prev) => prev.map(applyPatch));
    setCurrentQuestion((prev) => applyPatch(prev));
  };

  // Reveal correct answer on showing_results if not already populated (timeout / no-answer / rejoin)
  useEffect(() => {
    if (
      session?.status !== "showing_results" ||
      !currentQuestion ||
      quiz?.is_survey
    ) {
      return;
    }

    const alreadyRevealed = currentQuestion.options?.some((opt) => opt?.is_correct === true);
    if (alreadyRevealed) return;

    let cancelled = false;
    const fetchCorrectAnswer = async () => {
      try {
        const { data: correctIdx, error: answerErr } = await supabase.rpc(
          "get_session_question_answer",
          { p_session_id: sessionId, p_question_id: currentQuestion.id }
        );
        if (!cancelled && !answerErr && typeof correctIdx === "number") {
          patchQuestionCorrectOption(currentQuestion.id, correctIdx);
        }
      } catch (err) {
        console.error("[StudentQuiz] Error fetching question answer:", err);
      }
    };

    fetchCorrectAnswer();
    return () => {
      cancelled = true;
    };
  }, [session?.status, currentQuestion?.id, quiz?.is_survey, sessionId]);

  // Keep sessionRef in sync for accurate logging in poll callbacks
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  // Separate effect for realtime subscriptions and conditional fallback polling
  // Gated behind loading to avoid race condition with joinSession
  useEffect(() => {
    if (!sessionId || loading) return;

    let isMounted = true;
    realtimeStatusRef.current = null;

    const pollSessionState = async () => {
      if (!isMounted) return;
      if (typeof document !== "undefined" && document.hidden) return;
      const latest = sessionRef.current;
      if (latest?.status === "completed" || latest?.status === "cancelled") return;

      try {
        const { data: sessionData, error } = await supabase
          .from("quiz_sessions")
          .select("*")
          .eq("id", sessionId)
          .single();

        if (isMounted && !error && sessionData) {
          setSession(prev => {
            if (!prev || prev.status !== sessionData.status || prev.current_question_index !== sessionData.current_question_index) {
              return sessionData;
            }
            return prev;
          });
        }
      } catch (err) {
        console.error('[StudentQuiz] Error polling session:', err);
      }
    };

    const schedulePoll = (delayOverride = null) => {
      clearTimeout(pollTimerRef.current);
      if (!isMounted) return;
      const latest = sessionRef.current;
      if (latest?.status === "completed" || latest?.status === "cancelled") return;

      const interval =
        delayOverride ?? (realtimeStatusRef.current === "SUBSCRIBED" ? 25000 : 3000);
      pollTimerRef.current = setTimeout(async () => {
        if (!isMounted) return;
        await pollSessionState();
        schedulePoll();
      }, interval);
    };

    const cleanup = setupRealtimeSubscriptions((status) => {
      if (!isMounted) return;
      if (status === "SUBSCRIBED") {
        schedulePoll(25000);
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        schedulePoll(3000);
      }
    });

    schedulePoll(3000);

    const handleVisibilityChange = () => {
      if (!isMounted || document.hidden) return;
      if (realtimeStatusRef.current !== "SUBSCRIBED") {
        pollSessionState();
        schedulePoll(3000);
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      isMounted = false;
      realtimeStatusRef.current = null;
      cleanup();
      clearTimeout(pollTimerRef.current);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [sessionId, loading]);

  // Keep questionsRef in sync with questions state
  useEffect(() => {
    questionsRef.current = questions;
  }, [questions]);

  // Poll team details when waiting in Team Mode (visibility-aware + backoff when Realtime SUBSCRIBED)
  useEffect(() => {
    if (session?.mode !== "team" || session?.status !== "waiting" || !participant?.team_id) {
      fetchTeamInfoRef.current = null;
      return;
    }

    let isMounted = true;
    let teamPollTimer = null;
    const teamId = participant.team_id;

    const fetchTeamInfo = async () => {
      if (!isMounted) return;
      if (typeof document !== "undefined" && document.hidden) return;

      try {
        const hasCachedMeta = teamMetaRef.current && teamMetaRef.current.id === teamId;
        let teamData = hasCachedMeta ? teamMetaRef.current : null;
        let membersData = null;
        let memErr = null;

        if (!hasCachedMeta) {
          const [teamRes, membersRes] = await Promise.all([
            supabase
              .from("teams")
              .select("id, name, team_code, is_shared_device")
              .eq("id", teamId)
              .maybeSingle(),
            supabase
              .from("team_members")
              .select("id, student_id, users(name)")
              .eq("team_id", teamId),
          ]);
          if (teamRes.error || !teamRes.data) return;
          teamData = teamRes.data;
          teamMetaRef.current = teamData;
          membersData = membersRes.data;
          memErr = membersRes.error;
        } else {
          const membersRes = await supabase
            .from("team_members")
            .select("id, student_id, users(name)")
            .eq("team_id", teamId);
          membersData = membersRes.data;
          memErr = membersRes.error;
        }

        if (!memErr && isMounted && teamData) {
          const membersList = (membersData || []).map((m) => m.users?.name || t('common.student'));
          setTeamInfo({
            name: teamData.name,
            team_code: teamData.team_code,
            is_shared_device: teamData.is_shared_device,
            members: membersList,
          });
        }
      } catch (err) {
        console.error("[StudentQuiz] Error loading waiting room team info:", err);
      }
    };

    fetchTeamInfoRef.current = fetchTeamInfo;

    const scheduleTeamPoll = () => {
      clearTimeout(teamPollTimer);
      if (!isMounted) return;
      const delay = realtimeStatusRef.current === "SUBSCRIBED" ? 8000 : 3000;
      teamPollTimer = setTimeout(async () => {
        if (!isMounted) return;
        await fetchTeamInfo();
        scheduleTeamPoll();
      }, delay);
    };

    const handleVisibilityChange = () => {
      if (!isMounted || document.hidden) return;
      fetchTeamInfo();
      scheduleTeamPoll();
    };

    fetchTeamInfo();
    scheduleTeamPoll();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      isMounted = false;
      fetchTeamInfoRef.current = null;
      clearTimeout(teamPollTimer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [session?.mode, session?.status, participant?.team_id, t]);

  const handleLeaveWaitingTeam = () => {
    setConfirmModal({
      isOpen: true,
      title: t('student.leaveTeamTitle', 'Leave Current Team?'),
      message: t('student.leaveTeamConfirm', 'Are you sure you want to leave this team? You will return to team selection and can join your partner\'s team.'),
      onConfirm: async () => {
        setLeavingTeam(true);
        try {
          await leaveTeamAndSession({
            sessionId: session.id,
            userId: appState.currentUser.id,
            teamId: participant.team_id,
          });
          // Store handoff so StudentDashboard -> CreateTeam opens directly to team selection for this session
          sessionStorage.setItem('quizapp_switch_team_session_id', session.id);
          setView("student-dashboard");
        } catch (err) {
          console.error("[StudentQuiz] Error leaving waiting room team:", err);
          setAlertModal({
            isOpen: true,
            title: t('common.error'),
            message: err.message || t('errors.somethingWentWrong'),
            type: "error",
          });
        } finally {
          setLeavingTeam(false);
        }
      },
    });
  };

  const joinSession = async () => {
    hasCheckedInitialRejoinAnswerRef.current = false;
    teamMetaRef.current = null;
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

      // Load quiz - avoid .single() to prevent 406 errors
      const { data: quizResults, error: quizError } = await supabase
        .from("quizzes")
        .select("*")
        .eq("id", session.quiz_id);

      if (quizError) {
        console.error("Quiz query failed:", quizError);
        throw new Error(`${t('errors.errorLoadingQuiz')}: ${quizError.message}`);
      }

      const quizData = quizResults && quizResults.length > 0 ? quizResults[0] : null;
      if (!quizData) {
        throw new Error(`${t('errors.quizNotFound')} (ID: ${session.quiz_id}). ${t('errors.quizMayBeDeleted')}`);
      }

      console.log('[StudentQuiz] Quiz loaded:', quizData.title);
      setQuiz(quizData);

      // Check if already a participant
      const { data: existingParticipant, error: checkParticipantError } = await supabase
        .from("session_participants")
        .select("*")
        .eq("session_id", sessionId)
        .eq("user_id", appState.currentUser.id)
        .maybeSingle();

      if (checkParticipantError) {
        console.error('[StudentQuiz] Error checking participant:', checkParticipantError);
      }

      if (existingParticipant) {
        setParticipant(existingParticipant);
      } else {
        // Join as new participant
        const { data: newParticipant, error: participantError } = await supabase
          .from("session_participants")
          .insert([
            {
              session_id: sessionId,
              user_id: appState.currentUser.id,
              score: 0,
            },
          ])
          .select()
          .single();

        if (participantError) throw participantError;
        setParticipant(newParticipant);
      }

      // Load questions after participant exists (RPC & RLS require participant row)
      let { data: questionsData, error: questionsError } = await supabase.rpc(
        "get_student_session_questions",
        { p_session_id: sessionId }
      );

      if (questionsError && (questionsError.code === "42883" || questionsError.code === "PGRST202")) {
        const fallback = await supabase
          .from("questions")
          .select("*")
          .eq("quiz_id", session.quiz_id)
          .order("order_index", { ascending: true });
        questionsData = fallback.data;
        questionsError = fallback.error;
      }

      if (questionsError) throw questionsError;

      // If session has a question_order, use it to reorder questions
      let orderedQuestions = questionsData || [];
      if (session.question_order) {
        orderedQuestions = session.question_order
          .map(id => orderedQuestions.find(q => q.id === id))
          .filter(Boolean);
      }

      setQuestions(orderedQuestions);

      // Load theme after participant exists (RLS requires participant row)
      if (quizData.theme_id) {
        const { data: themeResults, error: themeError } = await supabase
          .from("themes")
          .select("*")
          .eq("id", quizData.theme_id);

        if (!themeError && themeResults && themeResults.length > 0) {
          setTheme(themeResults[0]);
        } else {
          setTheme(null);
        }
      } else {
        setTheme(null);
      }

      // Initialize question index ref
      currentQuestionIndexRef.current = session.current_question_index;

      // Re-fetch latest session state to avoid stale data from the initial fetch
      // (the quiz may have started while we were loading questions/participant)
      const { data: latestSessionData } = await supabase
        .from("quiz_sessions")
        .select("*")
        .eq("id", sessionId);

      if (latestSessionData?.length > 0) {
        console.log('[StudentQuiz] Latest session status after join:', latestSessionData[0].status);
        setSession(latestSessionData[0]);
      }

      // Only run the rejoin answer recovery query if we joined mid-question or mid-results;
      // normal live joins (waiting/active) transition cleanly without any recovery fetch.
      const initialStatus = latestSessionData?.[0]?.status ?? session.status;
      if (initialStatus !== "question_active" && initialStatus !== "showing_results") {
        hasCheckedInitialRejoinAnswerRef.current = true;
      }

      setLoading(false);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  const setupRealtimeSubscriptions = (onStatusChange) => {
    let sessionChannel = supabase
      .channel(`student-session-${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "quiz_sessions",
          filter: `id=eq.${sessionId}`,
        },
        (payload) => {
          setSession(payload.new);
        }
      );

    if (participant?.team_id) {
      sessionChannel = sessionChannel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "team_members",
          filter: `team_id=eq.${participant.team_id}`,
        },
        () => {
          fetchTeamInfoRef.current?.();
        }
      );
    }

    sessionChannel.subscribe((status) => {
      realtimeStatusRef.current = status;
      onStatusChange?.(status);
      if (status === 'CHANNEL_ERROR') {
        console.error('[StudentQuiz] Error subscribing to session channel');
      }
    });

    return () => {
      realtimeStatusRef.current = null;
      supabase.removeChannel(sessionChannel);
    };
  };

  // Countdown timer effect
  const isCountdownActive = showCountdown && countdown > 0;
  useEffect(() => {
    if (!isCountdownActive) return;
    const timer = setInterval(() => {
      setCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [isCountdownActive]);

  useEffect(() => {
    if (showCountdown && countdown === 0) {
      setShowCountdown(false);
    }
  }, [showCountdown, countdown]);

  // Thinking time countdown effect (Team & Defuse modes: 5s before 4s answer reveal)
  const isThinkingCountdownActive =
    session?.status === "question_active" && isThinkingTime && thinkingCountdown > 0;
  useEffect(() => {
    if (!isThinkingCountdownActive) return;
    const timer = setInterval(() => {
      setThinkingCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [isThinkingCountdownActive]);

  useEffect(() => {
    if (session?.status === "question_active" && isThinkingTime && thinkingCountdown === 0) {
      setIsThinkingTime(false);
    }
  }, [session?.status, isThinkingTime, thinkingCountdown]);

  // Answer reveal countdown effect - show answers after 4 seconds (waits for thinking time to finish)
  const isRevealCountdownActive =
    session?.status === "question_active" &&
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

  // Timer countdown - only starts after answers are revealed (Classic / Team modes)
  const isQuestionTimerActive =
    session?.mode !== "defuse" &&
    session?.status === "question_active" &&
    !isThinkingTime &&
    timeRemaining > 0 &&
    !hasAnswered &&
    showAnswers;
  useEffect(() => {
    if (!isQuestionTimerActive) return;
    const timer = setInterval(() => {
      setTimeRemaining((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [isQuestionTimerActive]);

  // Synchronize Defuse Mode timer from session updates
  useEffect(() => {
    if (session?.mode === "defuse") {
      const total = session.bomb_total_time || calculateTotalQuizTime(questions);
      setBombTotalTime(total);

      if (session.bomb_time_remaining !== undefined && session.bomb_time_remaining !== null) {
        setBombTimeRemaining(session.bomb_time_remaining);
      } else if (bombTimeRemaining === 0 && total > 0) {
        setBombTimeRemaining(total);
      }

      if (session.bomb_exploded) {
        setExploded(true);
        setShowExplosionAnim(true);
      }
    }
  }, [
    session?.mode,
    session?.bomb_time_remaining,
    session?.bomb_total_time,
    session?.bomb_exploded,
    questions,
  ]);

  // Defuse Mode master countdown on student side while question is active
  const isBombTimerActive =
    session?.mode === "defuse" &&
    session?.status === "question_active" &&
    bombTimeRemaining > 0 &&
    showAnswers &&
    !exploded;
  useEffect(() => {
    if (!isBombTimerActive) return;
    const timer = setInterval(() => {
      setBombTimeRemaining((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [isBombTimerActive]);

  useEffect(() => {
    if (
      session?.mode === "defuse" &&
      session?.status === "question_active" &&
      showAnswers &&
      !exploded &&
      bombTotalTime > 0 &&
      bombTimeRemaining === 0
    ) {
      setExploded(true);
      setShowExplosionAnim(true);
    }
  }, [session?.mode, session?.status, showAnswers, exploded, bombTotalTime, bombTimeRemaining]);

  const submitAnswer = async (optionIndex) => {
    if (hasAnswered || !currentQuestion || !participant) return;
    if (submittingRef.current) return;
    submittingRef.current = true;

    try {
      navigator.vibrate?.(30);
    } catch {
      // Ignore vibration API unavailability
    }

    setSelectedOption(optionIndex);

    try {
      // If answers are randomized, map the shuffled index back to the original
      let originalIndex = optionIndex;
      if (session?.randomize_answers) {
        const { shuffledToOriginal } = buildAnswerShuffleMap(currentQuestion.options, sessionId, currentQuestion.id);
        originalIndex = shuffledToOriginal[optionIndex];
      }

      const isSurvey = Boolean(quiz?.is_survey);
      const timeTaken = Math.max(0, (currentQuestion.time_limit || 30) - timeRemaining);

      const { data: rpcResult, error: rpcError } = await supabase.rpc(
        "submit_live_answer",
        {
          p_session_id: sessionId,
          p_participant_id: participant.id,
          p_question_id: currentQuestion.id,
          p_selected_option_index: originalIndex,
          p_time_taken: timeTaken,
        }
      );

      if (rpcError) {
        if (rpcError.code === "42883" || rpcError.code === "PGRST202") {
          // Legacy fallback when Part 1 RPC is not deployed yet
          const isCorrect = isSurvey ? false : Boolean(currentQuestion.options[originalIndex]?.is_correct);
          setWasCorrect(isCorrect);

          const timeLimit = currentQuestion.time_limit || 30;
          const timeBonus = Math.floor((timeRemaining / timeLimit) * (currentQuestion.points || 0));
          const points = !isSurvey && isCorrect ? (currentQuestion.points || 0) + timeBonus : 0;
          setPointsEarned(points);
          setHasAnswered(true);

          const { error: answerError } = await supabase.from("quiz_answers").insert([
            {
              session_id: sessionId,
              participant_id: participant.id,
              question_id: currentQuestion.id,
              selected_option_index: originalIndex,
              is_correct: isCorrect,
              points_earned: points,
              time_taken: timeTaken,
            },
          ]);

          if (answerError) throw answerError;

          if (!isSurvey && points > 0) {
            const { data: newScore, error: incError } = await supabase.rpc(
              'increment_participant_score',
              { p_participant_id: participant.id, p_delta: points }
            );

            if (incError) {
              console.error('[StudentQuiz] increment RPC failed:', incError.message);
              setParticipant((prev) => (prev ? { ...prev, score: prev.score + points } : prev));
            } else {
              setParticipant((prev) =>
                prev ? { ...prev, score: typeof newScore === 'number' ? newScore : prev.score + points } : prev
              );
            }
          }
          return;
        }
        throw rpcError;
      }

      const res = Array.isArray(rpcResult) ? rpcResult[0] : rpcResult;
      const serverIsCorrect = isSurvey ? false : Boolean(res?.is_correct);
      const serverPoints = isSurvey ? 0 : (typeof res?.points_earned === "number" ? res.points_earned : 0);

      setWasCorrect(serverIsCorrect);
      setPointsEarned(serverPoints);
      setHasAnswered(true);

      if (typeof res?.new_score === "number") {
        setParticipant((prev) => (prev ? { ...prev, score: res.new_score } : prev));
      }

      if (!isSurvey && typeof res?.correct_option_index === "number") {
        patchQuestionCorrectOption(currentQuestion.id, res.correct_option_index);
      }
    } catch (err) {
      // Submit failed — let the student retry
      setHasAnswered(false);
      submittingRef.current = false;
      setSelectedOption(null);
      setAlertModal({ isOpen: true, title: t('common.error'), message: t('errors.errorSubmittingAnswer') + ": " + err.message, type: "error" });
    }
  };

  const backgroundStyle = useMemo(() => {
    if (theme?.background_image_url) {
      return {
        backgroundImage: `url(${theme.background_image_url})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundAttachment: "scroll",
      };
    }
    if (theme) {
      return {
        background: `linear-gradient(135deg, ${theme.primary_color}, ${theme.secondary_color})`,
      };
    }
    if (quiz?.background_image_url) {
      return {
        backgroundImage: `url(${quiz.background_image_url})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundAttachment: "scroll",
      };
    }
    return { background: DEFAULT_THEME_GRADIENT };
  }, [theme?.background_image_url, theme?.primary_color, theme?.secondary_color, quiz?.background_image_url]);
  const textColor = theme?.text_color || DEFAULT_THEME_TEXT_COLOR;

  const isQuestionInteractive =
    session?.status === "question_active" &&
    Boolean(currentQuestion) &&
    !isThinkingTime &&
    showAnswers &&
    !hasAnswered &&
    !(session?.mode === "defuse" ? bombTimeRemaining === 0 : timeRemaining === 0);

  const submitAnswerRef = useRef(submitAnswer);
  useEffect(() => {
    submitAnswerRef.current = submitAnswer;
  });

  useEffect(() => {
    if (!isQuestionInteractive) return;
    const handleKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const idx = Number(e.key) - 1;
      if (!Number.isInteger(idx) || idx < 0 || idx > 3) return;
      const opts = session?.randomize_answers
        ? buildAnswerShuffleMap(currentQuestion.options, sessionId, currentQuestion.id).shuffledOptions
        : currentQuestion.options;
      const chosen = opts?.[idx];
      if (chosen && (chosen.text || chosen.image_url)) {
        e.preventDefault();
        submitAnswerRef.current(idx);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isQuestionInteractive, session?.randomize_answers, currentQuestion, sessionId]);

  const renderContent = () => {
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={backgroundStyle}>
        <p className="text-2xl" style={{ color: textColor }}>{t('student.joiningQuiz')}</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <p className="text-xl text-red-600 mb-4">{t('common.error')}: {error}</p>
          <button
            onClick={() => {
              clearActiveSession();
              setView("student-dashboard");
            }}
            className="bg-blue-700 text-white px-6 py-3 rounded-lg hover:bg-blue-800"
          >
            {t('student.backToDashboard')}
          </button>
        </div>
      </div>
    );
  }

  // Terminal states checked FIRST — these must take priority over any local state
  // (e.g. showCountdown) or intermediate status renders

  // Quiz cancelled
  if (session.status === "cancelled") {
    return (
      <div className="min-h-screen flex items-center justify-center" style={backgroundStyle}>
        <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-12 text-center max-w-md">
          <div className="text-6xl mb-6">🚫</div>
          <h2 className="text-3xl font-bold mb-4">{t('session.quizCancelled')}</h2>
          <p className="text-gray-600 mb-8">
            {t('session.quizCancelledByTeacher')}
          </p>
          <button
            onClick={() => {
              clearActiveSession();
              setView("student-dashboard");
            }}
            className="bg-blue-700 text-white px-8 py-3 rounded-lg hover:bg-blue-800 text-xl font-semibold"
          >
            {t('student.backToDashboard')}
          </button>
        </div>
      </div>
    );
  }

  // Quiz completed
  if (session.status === "completed") {
    if (quiz?.is_survey) {
      return (
        <div className="min-h-screen flex items-center justify-center" style={backgroundStyle}>
          <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-12 text-center max-w-md">
            <div className="text-6xl mb-6">📊</div>
            <h2 className="text-4xl font-bold mb-6">{t('student.surveyComplete', 'Survey Complete!')}</h2>
            <p className="text-gray-600 mb-8">
              {t('student.thankYouForParticipation', 'Thank you for your participation!')}
            </p>
            <button
              onClick={() => {
                clearActiveSession();
                setView("student-dashboard");
              }}
              className="bg-blue-700 text-white px-8 py-3 rounded-lg hover:bg-blue-800 text-xl font-semibold w-full"
            >
              {t('student.backToDashboard')}
            </button>
          </div>
        </div>
      );
    }

    if (isDefuseMode) {
      const isExploded = session.bomb_exploded || exploded;
      return (
        <div className="min-h-screen flex items-center justify-center p-4" style={backgroundStyle}>
          {isExploded && showExplosionAnim && (
            <ExplosionAnimation onAnimationComplete={() => setShowExplosionAnim(false)} />
          )}
          <div className={`bg-neutral-900/95 border-4 ${
            isExploded ? "border-red-600 shadow-red-950/70" : "border-emerald-500 shadow-emerald-950/50"
          } text-white backdrop-blur-sm rounded-2xl shadow-2xl p-8 sm:p-12 text-center max-w-md w-full`}>
            <div className="text-6xl mb-4">{isExploded ? "💥" : "🎉"}</div>
            <h2 className={`text-3xl sm:text-4xl font-black mb-2 ${
              isExploded ? "text-red-500" : "text-emerald-400"
            }`}>
              {isExploded ? "BOMB DETONATED!" : "BOMB DEFUSED!"}
            </h2>
            <p className="text-neutral-300 mb-6 font-medium text-sm sm:text-base">
              {isExploded
                ? "The countdown reached zero before defusal was complete."
                : "Mission accomplished! The quiz was completed before detonation."}
            </p>

            <div className="bg-neutral-950 rounded-xl p-6 mb-4 border border-neutral-800">
              <p className="text-neutral-400 text-sm mb-1">{t('student.finalScore')}</p>
              <p className={`text-5xl font-black font-mono ${
                isExploded ? "text-red-400" : "text-emerald-400"
              }`}>
                {participant?.score || 0}
              </p>
              <p className="text-neutral-400 mt-1 text-sm">{t('quiz.points')}</p>
            </div>

            {correctAnswers !== null && (
              <div className="bg-neutral-950 rounded-xl p-4 mb-6 border border-neutral-800">
                <p className="text-2xl font-bold text-amber-400 font-mono">
                  {correctAnswers} / {questions.length}
                </p>
                <p className="text-neutral-400 text-sm mt-0.5">{t('student.questionsCorrect')}</p>
              </div>
            )}

            <button
              onClick={() => {
                clearActiveSession();
                setView("student-dashboard");
              }}
              className={`${
                isExploded ? "bg-red-600 hover:bg-red-700" : "bg-emerald-600 hover:bg-emerald-700"
              } text-white px-8 py-3 rounded-xl text-lg font-bold w-full transition shadow-lg`}
            >
              {t('student.backToDashboard')}
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen flex items-center justify-center" style={backgroundStyle}>
        <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-12 text-center max-w-md">
          <Trophy className="mx-auto mb-6 text-yellow-500" size={80} />
          <h2 className="text-4xl font-bold mb-6">{t('student.quizComplete')}</h2>

          <div className="bg-blue-50 rounded-xl p-8 mb-6">
            <p className="text-gray-600 mb-2">{t('student.finalScore')}</p>
            <p className="text-5xl font-bold text-blue-700">
              {participant?.score || 0}
            </p>
            <p className="text-gray-600 mt-2">{t('quiz.points')}</p>
          </div>

          {correctAnswers !== null && (
            <div className="bg-green-50 rounded-xl p-6 mb-6">
              <p className="text-2xl font-bold text-green-700">
                {correctAnswers} / {questions.length}
              </p>
              <p className="text-gray-600 mt-1">{t('student.questionsCorrect')}</p>
            </div>
          )}

          <p className="text-gray-600 mb-6">{t('student.greatJob')}</p>

          <button
            onClick={() => {
              clearActiveSession();
              setView("student-dashboard");
            }}
            className="bg-blue-700 text-white px-8 py-3 rounded-lg hover:bg-blue-800 text-xl font-semibold"
          >
            {t('student.backToDashboard')}
          </button>
        </div>
      </div>
    );
  }

  // Show countdown screen
  if (showCountdown) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={backgroundStyle}>
        <div className="text-center">
          <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-12 max-w-md">
            <h1 className="text-4xl font-bold text-gray-800 mb-8">{quiz?.title}</h1>
            <div className="mb-4">
              <p className="text-gray-600 mb-4">{t('student.startingIn')}</p>
              <div className="text-6xl md:text-8xl font-bold animate-pulse" style={{ color: theme?.primary_color || DEFAULT_THEME_PRIMARY }}>
                {countdown}
              </div>
            </div>
            <p className="text-sm text-gray-500 mt-6">
              {t('student.getReadyQuizStarting')}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Waiting for quiz to start
  if (session.status === "waiting") {
    const isTeam = session.mode === "team" && participant?.team_id;

    return (
      <div className="min-h-screen flex items-center justify-center p-4" style={backgroundStyle}>
        <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-8 sm:p-10 text-center max-w-md w-full">
          <div className="animate-pulse text-5xl mb-3">⏳</div>
          <h2 className="text-3xl font-bold mb-2">{t('student.youreIn')}</h2>
          <p className="text-gray-600 mb-3 text-sm">
            {t('student.waitingForTeacherToStart')}
          </p>
          <p className="text-base font-semibold mb-6" style={{ color: theme?.primary_color || DEFAULT_THEME_PRIMARY }}>
            {quiz?.title}
          </p>

          {isTeam && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-6 text-left">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs uppercase tracking-wider text-blue-600 font-bold">
                  {t('student.yourTeam', 'Your Team')}
                </span>
                {teamInfo?.team_code && !teamInfo.is_shared_device && (
                  <span className="text-xs font-mono font-bold bg-white text-blue-700 px-2 py-0.5 rounded border border-blue-200">
                    {t('student.teamCode')}: {teamInfo.team_code}
                  </span>
                )}
              </div>

              <div className="text-xl font-bold text-blue-900 mb-3">
                {teamInfo?.name || t('student.team')}
              </div>

              {/* Members */}
              <div className="border-t border-blue-200 pt-2.5">
                <div className="flex items-center justify-between text-xs font-semibold text-blue-800 mb-1.5">
                  <span className="flex items-center gap-1">
                    <Users size={14} />
                    {t('student.teammates', 'Teammates')} ({teamInfo?.members?.length || 1})
                  </span>
                  {teamInfo?.members?.length === 1 && (
                    <span className="text-amber-600 font-normal">
                      {t('student.waitingForTeammates', 'Waiting for partner...')}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                  {(teamInfo?.members || [appState.currentUser?.name || "You"]).map((name, idx) => (
                    <span
                      key={idx}
                      className="inline-block bg-white text-blue-800 text-xs px-2 py-0.5 rounded border border-blue-200 font-medium"
                    >
                      {name}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Leave / Switch Team Escape Hatch */}
          {isTeam && (
            <button
              onClick={handleLeaveWaitingTeam}
              disabled={leavingTeam}
              className="w-full bg-gray-100 hover:bg-red-50 text-gray-700 hover:text-red-700 border border-gray-300 hover:border-red-300 px-4 py-2.5 rounded-xl font-medium text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <ArrowLeft size={16} />
              {leavingTeam ? t('student.leavingTeam', 'Leaving team...') : t('student.leaveTeam', 'Leave / Switch Team')}
            </button>
          )}
        </div>
      </div>
    );
  }

  // Question active — show loading spinner while currentQuestion is being set
  if (session.status === "question_active" && !currentQuestion) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={backgroundStyle}>
        <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-12 text-center max-w-md">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-700 mx-auto mb-4"></div>
          <p className="text-gray-600">{t('student.getReadyQuizStarting')}</p>
        </div>
      </div>
    );
  }

  // Question active
  if (session.status === "question_active" && currentQuestion) {
    const answerStyles = [
      { bg: "bg-red-500", hover: "hover:bg-red-600", ring: "ring-red-400", icon: Heart },
      { bg: "bg-blue-600", hover: "hover:bg-blue-700", ring: "ring-blue-400", icon: Spade },
      { bg: "bg-orange-500", hover: "hover:bg-orange-600", ring: "ring-orange-400", icon: Diamond },
      { bg: "bg-green-500", hover: "hover:bg-green-600", ring: "ring-green-400", icon: Club },
    ];

    // If randomize_answers is enabled, shuffle the options for display
    const shouldShuffleAnswers = session?.randomize_answers;
    const { shuffledOptions: displayOptions } = shouldShuffleAnswers
      ? buildAnswerShuffleMap(currentQuestion.options, sessionId, currentQuestion.id)
      : { shuffledOptions: currentQuestion.options };

    return (
      <div className="min-h-screen" style={backgroundStyle}>
        <div className="container mx-auto p-4">
          {/* Header */}
          <div className="bg-white/95 backdrop-blur-sm rounded-xl shadow-lg p-4 mb-4">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-3">
                {isDefuseMode ? (
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">💣</span>
                    <span className="text-2xl sm:text-3xl font-mono font-black text-red-600">
                      {formatBombTime(bombTimeRemaining)}
                    </span>
                  </div>
                ) : (
                  <>
                    <Clock size={24} className="text-blue-700" />
                    <span className="text-3xl font-bold text-blue-700">
                      {timeRemaining}s
                    </span>
                  </>
                )}
              </div>
              {!quiz?.is_survey && (
                <div className="text-right">
                  <p className="text-sm text-gray-600">{t('session.yourScore')}</p>
                  <p className="text-2xl font-bold text-blue-700">
                    {participant?.score || 0}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Question */}
          <div className="p-6 mb-4">
            <div className="text-center mb-6">
              {isDefuseMode && (
                <div className="mb-6 flex justify-center">
                  <BombDevice
                    timeRemaining={bombTimeRemaining}
                    totalTime={bombTotalTime}
                    isPaused={!showAnswers}
                    size="md"
                  />
                </div>
              )}
              <p className="text-white/80 mb-2 drop-shadow-lg">
                {t('quiz.question')} {session.current_question_index + 1} {t('student.of')} {questions.length}
              </p>
              <h2
                className={`font-bold mb-4 transition-all duration-300 text-white drop-shadow-lg ${showAnswers ? 'text-3xl' : 'text-4xl'}`}
                style={{ textShadow: '2px 2px 6px rgba(0,0,0,0.7), 0 0 20px rgba(0,0,0,0.4)' }}
              >
                {currentQuestion.question_text}
              </h2>

              {/* Media Display */}
              {currentQuestion.image_url && (
                <img
                  src={currentQuestion.image_url}
                  alt="Question"
                  className="max-w-[min(100%,28rem)] mx-auto rounded-lg shadow-lg mb-4"
                />
              )}
              {currentQuestion.video_url && (
                <AutoPlayVideo
                  src={currentQuestion.video_url}
                  className="max-w-[min(100%,28rem)] mx-auto rounded-lg shadow-lg mb-4"
                  reloadKey={currentQuestion.id}
                />
              )}
              {currentQuestion.gif_url && (
                <img
                  src={currentQuestion.gif_url}
                  alt="GIF"
                  className="max-w-[min(100%,28rem)] mx-auto rounded-lg shadow-lg mb-4"
                />
              )}
            </div>

            {/* Answer Options - shown after 4 second delay */}
            {showAnswers ? (
              <div className="relative rounded-xl overflow-hidden">
                {(theme?.background_image_url || quiz?.background_image_url) && (
                  <div
                    className="absolute inset-0 opacity-15"
                    style={{
                      backgroundImage: `url(${theme?.background_image_url || quiz?.background_image_url})`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }}
                  />
                )}
                <div className="relative grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
                {displayOptions?.map((opt, idx) => {
                  // Skip empty options (no text and no image)
                  if (!opt.text && !opt.image_url) return null;

                  const style = answerStyles[idx];
                  const IconComponent = style.icon;
                  const isTimeOut = isDefuseMode ? bombTimeRemaining === 0 : timeRemaining === 0;

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => submitAnswer(idx)}
                      disabled={hasAnswered || isTimeOut}
                      className={`${style.bg} ${!hasAnswered && !isTimeOut ? style.hover : ""
                        } ${selectedOption === idx ? `ring-4 ${style.ring}` : ""
                        } min-h-16 text-white ${opt.image_url ? "p-2" : "p-3 sm:p-4 md:p-6 lg:p-8"} rounded-lg text-sm sm:text-base md:text-xl lg:text-2xl font-bold transition-all disabled:opacity-60 disabled:cursor-not-allowed flex flex-col items-center justify-center relative focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/80`}
                    >
                      {!opt.image_url && <IconComponent size={28} className="shrink-0" fill="white" />}
                      {opt.image_url ? (
                        <img
                          src={opt.image_url}
                          alt={opt.text || `Option ${idx + 1}`}
                          className="max-h-36 sm:max-h-48 md:max-h-64 w-full object-contain rounded"
                        />
                      ) : (
                        <span className="text-center">{opt.text}</span>
                      )}
                    </button>
                  );
                })}
                </div>
              </div>
            ) : (
              <div className="flex justify-center py-6">
                <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-xl px-8 py-6 flex flex-col items-center">
                  <p className={`text-lg font-semibold mb-4 ${isThinkingTime ? "text-yellow-700" : "text-gray-700"}`}>
                    {isThinkingTime ? `${t('teacher.thinking')}...` : t('quiz.revealingAnswersIn')}
                  </p>
                  <div className="relative">
                    <svg
                      key={isThinkingTime ? "student-thinking-ring" : "student-reveal-ring"}
                      className="w-24 h-24"
                      viewBox="0 0 100 100"
                    >
                      <circle
                        cx="50"
                        cy="50"
                        r="45"
                        fill="none"
                        stroke={TRACK_RING_BG}
                        strokeWidth="8"
                      />
                      <circle
                        cx="50"
                        cy="50"
                        r="45"
                        fill="none"
                        stroke={isThinkingTime ? TRACK_RING_WARNING : (theme?.primary_color || DEFAULT_THEME_PRIMARY)}
                        strokeWidth="8"
                        strokeLinecap="round"
                        strokeDasharray="283"
                        strokeDashoffset="283"
                        transform="rotate(-90 50 50)"
                        style={{
                          animation: `circleProgress ${isThinkingTime ? 5 : 4}s linear forwards`
                        }}
                      />
                    </svg>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span
                        className={`text-4xl font-bold ${isThinkingTime ? "text-yellow-700" : ""}`}
                        style={!isThinkingTime ? { color: theme?.primary_color || DEFAULT_THEME_PRIMARY } : undefined}
                      >
                        {isThinkingTime ? thinkingCountdown : answerRevealCountdown}
                      </span>
                    </div>
                  </div>
                  <p className="text-sm text-gray-500 mt-4">{t('quiz.getReady')}</p>
                </div>
                <style>{`
                  @keyframes circleProgress {
                    from { stroke-dashoffset: 283; }
                    to { stroke-dashoffset: 0; }
                  }
                `}</style>
              </div>
            )}

            {/* Feedback after answering */}
            {hasAnswered && (
              quiz?.is_survey ? (
                <div aria-live="polite" className="mt-6 p-4 rounded-xl text-center bg-blue-100 text-blue-800">
                  <p className="text-2xl font-bold">✓ {t('student.answerSubmitted', 'Answer Submitted')}</p>
                  <p className="text-sm mt-2 opacity-75">
                    {t('student.waitingForOtherPlayers', 'Waiting for other players...')}
                  </p>
                </div>
              ) : (
                <div
                  aria-live="polite"
                  className={`mt-6 p-4 rounded-xl text-center ${wasCorrect ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
                    }`}
                >
                  <p className="text-2xl font-bold">
                    {wasCorrect ? `✓ ${t('session.correctAnswer')}` : `✗ ${t('student.incorrect')}`}
                  </p>
                  <p className="text-lg">
                    {wasCorrect
                      ? `+${pointsEarned || currentQuestion.points} ${t('quiz.points')}!`
                      : t('student.betterLuckNextTime')}
                  </p>
                  <p className="text-sm mt-2 opacity-75">
                    Waiting for other players...
                  </p>
                </div>
              )
            )}

            {!hasAnswered && timeRemaining === 0 && (
              <div aria-live="polite" className="mt-6 p-4 rounded-xl text-center bg-gray-100 text-gray-800">
                <p className="text-2xl font-bold">{t('session.timeUp')}</p>
                <p className="text-lg">{t('student.waitingForResults')}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Showing results — show loading spinner while currentQuestion is being set
  if (session.status === "showing_results" && !currentQuestion) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={backgroundStyle}>
        <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-12 text-center max-w-md">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-700 mx-auto mb-4"></div>
          <p className="text-gray-600">{t('student.waitingForResults')}</p>
        </div>
      </div>
    );
  }

  // Showing results
  if (session.status === "showing_results" && currentQuestion) {
    if (quiz?.is_survey) {
      return (
        <div className="min-h-screen flex items-center justify-center" style={backgroundStyle}>
          <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-12 text-center max-w-md">
            <div className="text-6xl mb-4">👍</div>
            <h2 className="text-4xl font-bold text-blue-600 mb-6">{t('student.answerRecorded', 'Answer Recorded')}</h2>
            <p className="text-gray-600">
              {session.current_question_index >= questions.length - 1
                ? t('student.waitingForResults', 'Waiting for teacher to show final results...')
                : t('student.waitingForNextQuestion', 'Waiting for next question...')}
            </p>
          </div>
        </div>
      );
    }

    if (isDefuseMode) {
      return (
        <div className="min-h-screen py-8 px-4 flex items-center justify-center" style={backgroundStyle}>
          <CrisisScreen
            penaltyInfo={session.bomb_penalty_info}
            timeRemaining={session.bomb_time_remaining ?? bombTimeRemaining}
            totalTime={session.bomb_total_time ?? bombTotalTime}
            isThinkingTime={session.is_thinking_time}
            thinkingSeconds={session.thinking_time_remaining ?? 5}
          >
            <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-6 text-center max-w-md mx-auto w-full">
              <div className="mb-4">
                {wasCorrect ? (
                  <>
                    <div className="text-5xl mb-2">🎉</div>
                    <h2 className="text-3xl font-bold text-green-600 mb-1">{t('session.correctAnswer')}</h2>
                  </>
                ) : (
                  <>
                    <div className="text-5xl mb-2">😔</div>
                    <h2 className="text-3xl font-bold text-red-600 mb-1">{t('student.incorrect')}</h2>
                  </>
                )}
              </div>

              {showCorrectAnswer && (
                <div className="mb-4">
                  <p className="text-gray-600 mb-2">{t('student.theCorrectAnswerWas')}</p>
                  {(() => {
                    const correctOpt = currentQuestion.options?.find((o) => o.is_correct);
                    return correctOpt?.image_url ? (
                      <img
                        src={correctOpt.image_url}
                        alt={correctOpt.text || "Correct answer"}
                        className="max-h-32 object-contain rounded mx-auto"
                      />
                    ) : (
                      <p className="text-xl font-bold text-green-600">
                        {correctOpt?.text}
                      </p>
                    );
                  })()}
                </div>
              )}

              <div className="bg-blue-50 rounded-xl p-4 inline-block px-8">
                <p className="text-gray-600 text-sm mb-1">{t('session.yourScore')}</p>
                <p className="text-3xl font-bold text-blue-700">
                  {participant?.score || 0}
                </p>
              </div>

              <p className="text-gray-600 mt-4">
                {session.current_question_index >= questions.length - 1
                  ? t('student.waitingForResults')
                  : t('student.waitingForNextQuestion')}
              </p>
            </div>
          </CrisisScreen>
        </div>
      );
    }

    return (
      <div className="min-h-screen flex items-center justify-center" style={backgroundStyle}>
        <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-12 text-center max-w-md">
          <div className="mb-6">
            {wasCorrect ? (
              <>
                <div className="text-6xl mb-4">🎉</div>
                <h2 className="text-4xl font-bold text-green-600 mb-2">{t('session.correctAnswer')}</h2>
              </>
            ) : (
              <>
                <div className="text-6xl mb-4">😔</div>
                <h2 className="text-4xl font-bold text-red-600 mb-2">{t('student.incorrect')}</h2>
              </>
            )}
          </div>

          {showCorrectAnswer && (
            <div className="mb-6">
              <p className="text-gray-600 mb-2">{t('student.theCorrectAnswerWas')}</p>
              {(() => {
                const correctOpt = currentQuestion.options?.find((o) => o.is_correct);
                return correctOpt?.image_url ? (
                  <img
                    src={correctOpt.image_url}
                    alt={correctOpt.text || "Correct answer"}
                    className="max-h-32 object-contain rounded mx-auto"
                  />
                ) : (
                  <p className="text-xl font-bold text-green-600">
                    {correctOpt?.text}
                  </p>
                );
              })()}
            </div>
          )}

          <div className="bg-blue-50 rounded-xl p-6">
            <p className="text-gray-600 mb-1">{t('session.yourScore')}</p>
            <p className="text-4xl font-bold text-blue-700">
              {participant?.score || 0}
            </p>
          </div>

          <p className="text-gray-600 mt-6">
            {session.current_question_index >= questions.length - 1
              ? t('student.waitingForResults')
              : t('student.waitingForNextQuestion')}
          </p>
        </div>
      </div>
    );
  }

  // Fallback for any other status (prevents white screen)
  return (
    <div className="min-h-screen flex items-center justify-center" style={backgroundStyle}>
      <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-12 text-center max-w-md">
        <div className="animate-pulse text-6xl mb-4">⏳</div>
        <h2 className="text-xl font-bold mb-4">{t('student.waitingForTeacherToStart')}</h2>
        {session?.status === "active" && (
          <p className="text-gray-600 mb-4">{t('student.getReadyQuizStarting')}</p>
        )}
        <p className="text-sm text-gray-500">Status: {session?.status}</p>

        <div className="mt-6">
          <button
            onClick={() => setView("student-dashboard")}
            className="text-blue-600 hover:text-blue-800 underline"
          >
            {t('student.backToDashboard')}
          </button>
        </div>
      </div>
    </div>
  );
  };

  return (
    <>
      {renderContent()}
      {showExplosionAnim && (
        <ExplosionAnimation onAnimationComplete={() => setShowExplosionAnim(false)} />
      )}
      <AlertModal
        isOpen={alertModal.isOpen}
        title={alertModal.title}
        message={alertModal.message}
        type={alertModal.type}
        onClose={() => setAlertModal({ ...alertModal, isOpen: false })}
      />
      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal({ ...confirmModal, isOpen: false })}
        confirmStyle="danger"
      />
    </>
  );
}
