import { useState, useEffect, useRef, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { buildAnswerShuffleMap } from "../utils/answerShuffle";
import { leaveTeamAndSession } from "../utils/teamCleanup";
import { calculateTotalQuizTime } from "../utils/defuseMode";
import { clearActiveSession } from "../utils/sessionPersistence";
import {
  createParticipantRow,
  fetchInitialRejoinAnswer,
  fetchParticipantCorrectCount,
  fetchParticipantRow,
  fetchQuestionCorrectAnswer,
  fetchQuizById,
  fetchSessionById,
  fetchStudentQuestions,
  fetchTeamLobbySnapshot,
  fetchThemeById,
  submitLiveAnswer,
  subscribeToStudentSession,
} from "../infrastructure/liveSessionRepository";

export default function useStudentQuizSession({ sessionId, currentUser, setView }) {
  const { t } = useTranslation();
  const userId = currentUser?.id;

  const [session, setSession] = useState(null);
  const [quiz, setQuiz] = useState(null);
  const [theme, setTheme] = useState(null);
  const [participant, setParticipant] = useState(null);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [selectedOption, setSelectedOption] = useState(null);
  const [hasAnswered, setHasAnswered] = useState(false);
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [wasCorrect, setWasCorrect] = useState(false);
  const [pointsEarned, setPointsEarned] = useState(0);
  const [countdown, setCountdown] = useState(0);
  const [thinkingCountdown, setThinkingCountdown] = useState(0);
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
  const [localExploded, setLocalExploded] = useState(false);
  const [showExplosionAnim, setShowExplosionAnim] = useState(false);

  // Refs for async/subscription callbacks
  const questionsRef = useRef([]);
  const sessionRef = useRef(null);
  const participantRef = useRef(null);
  const quizRef = useRef(null);
  const currentQuestionRef = useRef(null);
  const realtimeStatusRef = useRef(null);
  const pollTimerRef = useRef(null);
  const submittingRef = useRef(false);
  const hasCheckedInitialRejoinAnswerRef = useRef(false);
  const teamMetaRef = useRef(null);
  const fetchTeamInfoRef = useRef(null);
  const activeCountdownStartedRef = useRef(false);
  const explodedRef = useRef(false);
  const bombTimeRemainingRef = useRef(0);

  // Derived states (eliminates cascading synchronous setState-in-effect)
  const isDefuseMode = session?.mode === "defuse";
  const exploded = Boolean(session?.bomb_exploded) || localExploded;
  const showCountdown = countdown > 0;
  const isThinkingTime = session?.status === "question_active" && thinkingCountdown > 0;
  const showAnswers =
    session?.status === "question_active" && !isThinkingTime && answerRevealCountdown === 0;
  const showCorrectAnswer = session?.status === "showing_results";

  useEffect(() => {
    questionsRef.current = questions;
  }, [questions]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    participantRef.current = participant;
  }, [participant]);

  useEffect(() => {
    quizRef.current = quiz;
  }, [quiz]);

  useEffect(() => {
    currentQuestionRef.current = currentQuestion;
  }, [currentQuestion]);

  useEffect(() => {
    bombTimeRemainingRef.current = bombTimeRemaining;
  }, [bombTimeRemaining]);

  const patchQuestionCorrectOption = useCallback((questionId, correctIdx) => {
    if (typeof correctIdx !== "number") return;
    const applyPatch = (q) => {
      if (!q || q.id !== questionId || !Array.isArray(q.options)) return q;
      if (q.options[correctIdx]?.is_correct === true) return q;
      return {
        ...q,
        options: q.options.map((opt, idx) =>
          idx === correctIdx ? { ...opt, is_correct: true } : opt,
        ),
      };
    };
    setQuestions((prev) => prev.map(applyPatch));
    setCurrentQuestion((prev) => {
      const next = applyPatch(prev);
      currentQuestionRef.current = next;
      return next;
    });
  }, []);

  const applySessionState = useCallback(
    (nextSession, loadedQuestions, currentParticipant, currentQuiz) => {
      setSession(nextSession);
      sessionRef.current = nextSession;
      if (!nextSession) return;

      if (nextSession.mode === "defuse") {
        const total = nextSession.bomb_total_time || calculateTotalQuizTime(loadedQuestions);
        setBombTotalTime(total);

        if (nextSession.bomb_time_remaining !== undefined && nextSession.bomb_time_remaining !== null) {
          setBombTimeRemaining(nextSession.bomb_time_remaining);
          bombTimeRemainingRef.current = nextSession.bomb_time_remaining;
        } else if (bombTimeRemainingRef.current === 0 && total > 0) {
          setBombTimeRemaining(total);
          bombTimeRemainingRef.current = total;
        }

        if (nextSession.bomb_exploded && !explodedRef.current) {
          explodedRef.current = true;
          setLocalExploded(true);
          setShowExplosionAnim(true);
        }
      }

      if (!loadedQuestions || loadedQuestions.length === 0) return;

      if (nextSession.status === "active") {
        if (
          !activeCountdownStartedRef.current &&
          nextSession.current_question_index === 0 &&
          !currentQuestionRef.current
        ) {
          activeCountdownStartedRef.current = true;
          setCountdown(5);
        }
      } else if (nextSession.status === "question_active") {
        const questionData = loadedQuestions[nextSession.current_question_index];
        if (questionData) {
          if (!currentQuestionRef.current || currentQuestionRef.current.id !== questionData.id) {
            currentQuestionRef.current = questionData;
            setCountdown(0);
            setCurrentQuestion(questionData);
            setTimeRemaining(questionData.time_limit);
            setHasAnswered(false);
            submittingRef.current = false;
            setSelectedOption(null);
            setWasCorrect(false);
            setPointsEarned(0);
            const needsThinkingTime = nextSession.mode === "team" || nextSession.mode === "defuse";
            setThinkingCountdown(needsThinkingTime ? 5 : 0);
            setAnswerRevealCountdown(4);
          }
        } else {
          console.error("[StudentQuiz] Question not found at index:", nextSession.current_question_index);
        }
      } else if (nextSession.status === "showing_results") {
        const questionData = loadedQuestions[nextSession.current_question_index];
        if (questionData && (!currentQuestionRef.current || currentQuestionRef.current.id !== questionData.id)) {
          currentQuestionRef.current = questionData;
          setCurrentQuestion(questionData);
        }
        if (questionData && !currentQuiz?.is_survey) {
          const targetQuestion =
            currentQuestionRef.current?.id === questionData.id
              ? currentQuestionRef.current
              : questionData;
          const alreadyRevealed = targetQuestion?.options?.some((opt) => opt?.is_correct === true);
          if (!alreadyRevealed) {
            void fetchQuestionCorrectAnswer(nextSession.id, questionData.id)
              .then((correctIdx) => {
                if (typeof correctIdx === "number") {
                  patchQuestionCorrectOption(questionData.id, correctIdx);
                }
              })
              .catch((err) => {
                console.error("[StudentQuiz] Error fetching question answer:", err);
              });
          }
        }
      } else if (nextSession.status === "completed") {
        clearActiveSession();
        if (currentParticipant?.id) {
          void fetchParticipantCorrectCount(nextSession.id, currentParticipant.id)
            .then((count) => setCorrectAnswers(count))
            .catch((err) => {
              console.error("[StudentQuiz] Error fetching correct answer count:", err);
            });
        }
      } else if (nextSession.status === "cancelled") {
        clearActiveSession();
        setCountdown(0);
      }
    },
    [patchQuestionCorrectOption],
  );

  const joinSession = useCallback(async () => {
    hasCheckedInitialRejoinAnswerRef.current = false;
    teamMetaRef.current = null;
    activeCountdownStartedRef.current = false;
    explodedRef.current = false;

    try {
      const initialSession = await fetchSessionById(sessionId);
      if (!initialSession) {
        throw new Error(t("errors.quizSessionNotFound"));
      }
      setSession(initialSession);
      sessionRef.current = initialSession;

      let quizData;
      try {
        quizData = await fetchQuizById(initialSession.quiz_id);
      } catch (quizError) {
        console.error("Quiz query failed:", quizError);
        throw new Error(`${t("errors.errorLoadingQuiz")}: ${quizError.message}`);
      }

      if (!quizData) {
        throw new Error(
          `${t("errors.quizNotFound")} (ID: ${initialSession.quiz_id}). ${t("errors.quizMayBeDeleted")}`,
        );
      }

      setQuiz(quizData);
      quizRef.current = quizData;

      const existingParticipant = await fetchParticipantRow(sessionId, userId);
      const resolvedParticipant =
        existingParticipant ?? (await createParticipantRow(sessionId, userId));
      setParticipant(resolvedParticipant);
      participantRef.current = resolvedParticipant;

      const rawQuestions = await fetchStudentQuestions(sessionId, initialSession.quiz_id);
      let orderedQuestions = rawQuestions || [];
      if (initialSession.question_order) {
        orderedQuestions = initialSession.question_order
          .map((id) => orderedQuestions.find((q) => q.id === id))
          .filter(Boolean);
      }
      setQuestions(orderedQuestions);
      questionsRef.current = orderedQuestions;

      if (quizData.theme_id) {
        const themeData = await fetchThemeById(quizData.theme_id);
        setTheme(themeData);
      } else {
        setTheme(null);
      }

      const latestSession = await fetchSessionById(sessionId);
      const finalSession = latestSession ?? initialSession;

      // Only run the rejoin answer recovery query if we joined mid-question or mid-results;
      // normal live joins (waiting/active) transition cleanly without any recovery fetch.
      const initialStatus = finalSession.status;
      if (initialStatus !== "question_active" && initialStatus !== "showing_results") {
        hasCheckedInitialRejoinAnswerRef.current = true;
      }

      applySessionState(finalSession, orderedQuestions, resolvedParticipant, quizData);
      setLoading(false);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  }, [sessionId, userId, t, applySessionState]);

  useEffect(() => {
    if (!sessionId || !userId) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void joinSession();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, userId, joinSession]);

  // Check if user already answered the current question (initial rejoin/mount only)
  useEffect(() => {
    if (!currentQuestion || !participant) return;
    if (hasCheckedInitialRejoinAnswerRef.current) return;

    let cancelled = false;
    const checkExistingAnswer = async () => {
      try {
        const existingAnswer = await fetchInitialRejoinAnswer(
          sessionId,
          participant.id,
          currentQuestion.id,
        );

        if (cancelled) return;
        hasCheckedInitialRejoinAnswerRef.current = true;

        if (existingAnswer) {
          setHasAnswered(true);

          let displayIndex = existingAnswer.selected_option_index;
          if (session?.randomize_answers && currentQuestion) {
            const { shuffledToOriginal } = buildAnswerShuffleMap(
              currentQuestion.options,
              sessionId,
              currentQuestion.id,
            );
            displayIndex = shuffledToOriginal.indexOf(existingAnswer.selected_option_index);
          }
          setSelectedOption(displayIndex);
          setWasCorrect(Boolean(existingAnswer.is_correct));
          setPointsEarned(existingAnswer.points_earned ?? currentQuestion.points ?? 0);
          setThinkingCountdown(0);
          setAnswerRevealCountdown(0);
        }
      } catch (err) {
        if (!cancelled) {
          hasCheckedInitialRejoinAnswerRef.current = true;
        }
        console.error("[StudentQuiz] Error checking existing answer:", err);
      }
    };

    void checkExistingAnswer();
    return () => {
      cancelled = true;
    };
  }, [currentQuestion, participant, sessionId, session?.randomize_answers]);

  // Realtime subscription and conditional fallback polling (gated behind loading)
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
        const sessionData = await fetchSessionById(sessionId);
        if (isMounted && sessionData) {
          const prev = sessionRef.current;
          const changed =
            !prev ||
            prev.status !== sessionData.status ||
            prev.current_question_index !== sessionData.current_question_index ||
            prev.bomb_time_remaining !== sessionData.bomb_time_remaining ||
            prev.bomb_exploded !== sessionData.bomb_exploded ||
            prev.bomb_penalty_info !== sessionData.bomb_penalty_info;
          if (changed) {
            applySessionState(
              sessionData,
              questionsRef.current,
              participantRef.current,
              quizRef.current,
            );
          }
        }
      } catch (err) {
        console.error("[StudentQuiz] Error polling session:", err);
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

    const cleanup = subscribeToStudentSession({
      sessionId,
      teamId: participant?.team_id,
      onSessionUpdate: (nextSession) => {
        if (!isMounted) return;
        applySessionState(
          nextSession,
          questionsRef.current,
          participantRef.current,
          quizRef.current,
        );
      },
      onTeamMemberChange: () => {
        fetchTeamInfoRef.current?.();
      },
      onStatusChange: (status) => {
        realtimeStatusRef.current = status;
        if (!isMounted) return;
        if (status === "SUBSCRIBED") {
          schedulePoll(25000);
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          schedulePoll(3000);
        }
      },
    });

    schedulePoll(3000);

    const handleVisibilityChange = () => {
      if (!isMounted || document.hidden) return;
      if (realtimeStatusRef.current !== "SUBSCRIBED") {
        void pollSessionState();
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
  }, [sessionId, loading, participant?.team_id, applySessionState]);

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
        const snapshot = await fetchTeamLobbySnapshot(
          teamId,
          teamMetaRef.current,
          t("common.student"),
        );
        if (snapshot && isMounted) {
          teamMetaRef.current = snapshot.teamMeta;
          setTeamInfo(snapshot.teamInfo);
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
      void fetchTeamInfo();
      scheduleTeamPoll();
    };

    void fetchTeamInfo();
    scheduleTeamPoll();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      isMounted = false;
      fetchTeamInfoRef.current = null;
      clearTimeout(teamPollTimer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [session?.mode, session?.status, participant?.team_id, t]);

  // Countdown timer effect
  const isCountdownActive = countdown > 0;
  useEffect(() => {
    if (!isCountdownActive) return;
    const timer = setInterval(() => {
      setCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [isCountdownActive]);

  // Thinking time countdown effect (Team & Defuse modes: 5s before 4s answer reveal)
  const isThinkingCountdownActive =
    session?.status === "question_active" && thinkingCountdown > 0;
  useEffect(() => {
    if (!isThinkingCountdownActive) return;
    const timer = setInterval(() => {
      setThinkingCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [isThinkingCountdownActive]);

  // Answer reveal countdown effect (4s after thinking time)
  const isRevealCountdownActive =
    session?.status === "question_active" &&
    !isThinkingTime &&
    answerRevealCountdown > 0;
  useEffect(() => {
    if (!isRevealCountdownActive) return;
    const timer = setInterval(() => {
      setAnswerRevealCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [isRevealCountdownActive]);

  // Question timer countdown (Classic / Team modes, starts after answers are revealed)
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
      const next = Math.max(0, bombTimeRemainingRef.current - 1);
      bombTimeRemainingRef.current = next;
      setBombTimeRemaining(next);
      if (next === 0 && bombTotalTime > 0 && !explodedRef.current) {
        explodedRef.current = true;
        setLocalExploded(true);
        setShowExplosionAnim(true);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [isBombTimerActive, bombTotalTime]);

  const randomizeAnswers = Boolean(session?.randomize_answers);
  const isQuizSurvey = Boolean(quiz?.is_survey);

  const submitAnswer = useCallback(
    async (optionIndex) => {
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
        let originalIndex = optionIndex;
        if (randomizeAnswers) {
          const { shuffledToOriginal } = buildAnswerShuffleMap(
            currentQuestion.options,
            sessionId,
            currentQuestion.id,
          );
          originalIndex = shuffledToOriginal[optionIndex];
        }

        const timeLimit = currentQuestion.time_limit || 30;
        const timeTaken = Math.max(0, timeLimit - timeRemaining);

        const result = await submitLiveAnswer({
          sessionId,
          participantId: participant.id,
          questionId: currentQuestion.id,
          originalOptionIndex: originalIndex,
          timeTaken,
          selectedOption: currentQuestion.options?.[originalIndex],
          timeRemaining,
          timeLimit,
          basePoints: currentQuestion.points || 0,
          isSurvey: isQuizSurvey,
        });

        setWasCorrect(result.isCorrect);
        setPointsEarned(result.pointsEarned);
        setHasAnswered(true);

        if (typeof result.newScore === "number") {
          setParticipant((prev) => (prev ? { ...prev, score: result.newScore } : prev));
        } else if (typeof result.scoreDelta === "number" && result.scoreDelta > 0) {
          setParticipant((prev) =>
            prev ? { ...prev, score: prev.score + result.scoreDelta } : prev,
          );
        }

        if (!isQuizSurvey && typeof result.correctOptionIndex === "number") {
          patchQuestionCorrectOption(currentQuestion.id, result.correctOptionIndex);
        }
      } catch (err) {
        setHasAnswered(false);
        submittingRef.current = false;
        setSelectedOption(null);
        setAlertModal({
          isOpen: true,
          title: t("common.error"),
          message: `${t("errors.errorSubmittingAnswer")}: ${err.message}`,
          type: "error",
        });
      }
    },
    [
      hasAnswered,
      currentQuestion,
      participant,
      randomizeAnswers,
      sessionId,
      isQuizSurvey,
      timeRemaining,
      patchQuestionCorrectOption,
      t,
    ],
  );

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
  }, [submitAnswer]);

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
        submitAnswerRef.current?.(idx);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isQuestionInteractive, session?.randomize_answers, currentQuestion, sessionId]);

  const activeSessionId = session?.id;
  const activeSessionPin = session?.pin;
  const activeTeamId = participant?.team_id;

  const handleLeaveWaitingTeam = useCallback(() => {
    setConfirmModal({
      isOpen: true,
      title: t("student.leaveTeamTitle", "Leave Current Team?"),
      message: t(
        "student.leaveTeamConfirm",
        "Are you sure you want to leave this team? You will return to team selection and can join your partner's team.",
      ),
      onConfirm: async () => {
        setLeavingTeam(true);
        try {
          await leaveTeamAndSession({
            sessionId: activeSessionId,
            userId,
            teamId: activeTeamId,
          });
          try {
            if (activeSessionPin) {
              sessionStorage.setItem("quizapp_switch_team_pin", activeSessionPin);
            }
            if (activeSessionId) {
              sessionStorage.setItem("quizapp_switch_team_session_id", activeSessionId);
            }
          } catch {
            // Ignore storage errors
          }
          setView("student-dashboard");
        } catch (err) {
          console.error("[StudentQuiz] Error leaving waiting room team:", err);
          setAlertModal({
            isOpen: true,
            title: t("common.error"),
            message: err.message || t("errors.somethingWentWrong"),
            type: "error",
          });
        } finally {
          setLeavingTeam(false);
        }
      },
    });
  }, [activeSessionId, activeSessionPin, userId, activeTeamId, setView, t]);

  const closeAlertModal = useCallback(() => {
    setAlertModal((prev) => ({ ...prev, isOpen: false }));
  }, []);

  const closeConfirmModal = useCallback(() => {
    setConfirmModal((prev) => ({ ...prev, isOpen: false }));
  }, []);

  const dismissExplosionAnim = useCallback(() => {
    setShowExplosionAnim(false);
  }, []);

  const handleBackToDashboard = useCallback(() => {
    clearActiveSession();
    setView("student-dashboard");
  }, [setView]);

  return {
    session,
    quiz,
    theme,
    participant,
    currentQuestion,
    questions,
    selectedOption,
    hasAnswered,
    timeRemaining,
    loading,
    error,
    showCorrectAnswer,
    wasCorrect,
    pointsEarned,
    countdown,
    showCountdown,
    isThinkingTime,
    thinkingCountdown,
    showAnswers,
    answerRevealCountdown,
    alertModal,
    confirmModal,
    closeAlertModal,
    closeConfirmModal,
    correctAnswers,
    teamInfo,
    leavingTeam,
    isDefuseMode,
    bombTimeRemaining,
    bombTotalTime,
    exploded,
    showExplosionAnim,
    dismissExplosionAnim,
    submitAnswer,
    handleLeaveWaitingTeam,
    handleBackToDashboard,
  };
}
