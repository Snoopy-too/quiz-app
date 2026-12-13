import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { calculateTotalQuizTime, calculateDefusePenalty } from "../utils/defuseMode";
import { resolveBackgroundConfig } from "../utils/themeBackground";
import {
  buildGroupedTeams,
  haveAllParticipantsAnswered,
  retryWithBackoff,
  shuffleArray,
  sortParticipantsByScore,
  withTimeout,
} from "../domain/sessionTeams";
import {
  attributeSharedDeviceScores,
  fetchCurrentQuestionIndex,
  fetchLiveQuestionAnswers,
  fetchQuestionResultsAnswers,
  fetchSessionForStart,
  fetchSessionParticipantsWithTeams,
  fetchSessionSyncState,
  fetchTeacherSessionBundle,
  fetchThemeById,
  subscribeToTeacherSession,
  triggerLegacyTeamCleanup,
  updateQuizSessionRow,
} from "../infrastructure/teacherSessionRepository";
import useSessionTimers from "./useSessionTimers";

export default function useTeacherSession(sessionId) {
  const { t } = useTranslation();
  const tRef = useRef(t);

  const [session, setSession] = useState(null);
  const [quiz, setQuiz] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [shuffledQuestions, setShuffledQuestions] = useState([]);
  const [participants, setParticipants] = useState([]);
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
  const [alertModal, setAlertModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    type: "info",
  });
  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: null,
  });
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [allowSharedDevice, setAllowSharedDevice] = useState(false);
  const [teamScoringMode, setTeamScoringMode] = useState("combined");
  const [randomizeQuestions, setRandomizeQuestions] = useState(false);
  const [randomizeAnswers, setRandomizeAnswers] = useState(false);
  const [startingQuiz, setStartingQuiz] = useState(false);
  const [endingQuiz, setEndingQuiz] = useState(false);

  const currentQuestionRef = useRef(null);
  const sessionRef = useRef(null);
  const participantsRef = useRef([]);
  const questionsRef = useRef([]);
  const shuffledQuestionsRef = useRef([]);
  const showQuestionResultsRef = useRef(null);
  const showQuestionRef = useRef(null);
  const endQuizRef = useRef(null);
  const loadingResultsRef = useRef(false);
  const isTransitioningRef = useRef(false);
  const startingQuizRef = useRef(false);
  const endingQuizRef = useRef(false);
  const isMountedRef = useRef(true);

  const realtimeStatusRef = useRef(null);
  const serverUpdatedParticipantsRef = useRef(new Set());
  const appliedAnswerScoreIdsRef = useRef(new Set());

  const loadParticipantsTimerRef = useRef(null);
  const pollTimerRef = useRef(null);
  const autoAdvanceTimerRef = useRef(null);
  const earlyAdvanceTimerRef = useRef(null);
  const startQuizTimerRef = useRef(null);
  const thinkingTimerRef = useRef(null);

  const prevAllStudentsAnsweredRef = useRef(false);
  const prevQuestionIdForAnswersRef = useRef(null);

  const teams = useMemo(() => {
    if (session?.mode !== "team") return [];
    return buildGroupedTeams(participants, {
      team_scoring_mode: session?.team_scoring_mode,
    });
  }, [participants, session?.mode, session?.team_scoring_mode]);

  const allStudentsAnswered = useMemo(() => {
    if (session?.status !== "question_active" || participants.length === 0) {
      return false;
    }
    return haveAllParticipantsAnswered(participants, liveAnswers);
  }, [session?.status, participants, liveAnswers]);

  const handleBombDetonation = useCallback(async () => {
    console.warn("[TeacherControl] Bomb detonated! Time reached zero.");
    try {
      await updateQuizSessionRow(sessionId, {
        status: "completed",
        bomb_time_remaining: 0,
        bomb_exploded: true,
      });

      setSession((prev) =>
        prev
          ? {
              ...prev,
              status: "completed",
              bomb_time_remaining: 0,
              bomb_exploded: true,
            }
          : prev,
      );
    } catch (err) {
      console.error("[TeacherControl] Error updating bomb detonation state:", err);
    }
  }, [sessionId]);

  const {
    countdownValue,
    isThinkingTime,
    answerRevealCountdown,
    showAnswers,
    questionTimeRemaining,
    bombTotalTime,
    bombTimeRemaining,
    bombPenaltyInfo,
    bombExploded,
    questionTimeRemainingRef,
    bombTimeRemainingRef,
    bombTotalTimeRef,
    resetStartCountdown,
    prepareQuestionTimers,
    startActiveQuestionTimer,
    restoreActiveQuestionTimer,
    initializeBombTimer,
    applyDefusePenalty,
    markBombExploded,
    syncBombFromSessionUpdate,
  } = useSessionTimers({
    sessionStatus: session?.status,
    sessionMode: session?.mode,
    hasCurrentQuestion: Boolean(currentQuestion),
    allStudentsAnswered,
    onBombDetonate: handleBombDetonation,
  });

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  useEffect(() => {
    currentQuestionRef.current = currentQuestion;
  }, [currentQuestion]);

  const currentQuestionId = currentQuestion?.id ?? null;
  useEffect(() => {
    serverUpdatedParticipantsRef.current.clear();
    appliedAnswerScoreIdsRef.current.clear();
  }, [currentQuestionId]);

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

  // Auto-advance when all students answer, and restore timer if a late joiner arrives
  useEffect(() => {
    if (session?.status !== "question_active" || participants.length === 0) {
      prevAllStudentsAnsweredRef.current = false;
      prevQuestionIdForAnswersRef.current = currentQuestionId;
      return;
    }

    const isSameQuestion = prevQuestionIdForAnswersRef.current === currentQuestionId;
    const prevAllAnswered = prevAllStudentsAnsweredRef.current;
    prevQuestionIdForAnswersRef.current = currentQuestionId;
    prevAllStudentsAnsweredRef.current = allStudentsAnswered;

    if (isSameQuestion && !allStudentsAnswered && prevAllAnswered) {
      if (earlyAdvanceTimerRef.current) {
        console.warn("[TeacherControl] allAnswered flipped to false — cancelling early advance timer");
        clearTimeout(earlyAdvanceTimerRef.current);
        earlyAdvanceTimerRef.current = null;
      }
      if (sessionRef.current?.mode !== "defuse" && !autoAdvanceTimerRef.current) {
        const remaining = Math.max(1, questionTimeRemainingRef.current || 5);
        const cqi = sessionRef.current?.current_question_index ?? 0;
        autoAdvanceTimerRef.current = setTimeout(() => {
          showQuestionResultsRef.current?.(cqi);
        }, remaining * 1000);
      }
    }

    if (allStudentsAnswered && !earlyAdvanceTimerRef.current) {
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      console.log("[TeacherControl] All students answered! Auto-advancing to results in 2 seconds...");
      earlyAdvanceTimerRef.current = setTimeout(() => {
        earlyAdvanceTimerRef.current = null;
        console.log("[TeacherControl] Auto-advancing to results now");
        const cqi = sessionRef.current?.current_question_index ?? 0;
        showQuestionResultsRef.current?.(cqi);
      }, 2000);
    }
  }, [allStudentsAnswered, currentQuestionId, participants.length, session?.status, questionTimeRemainingRef]);

  const showErrorAlert = useCallback((title, message) => {
    setAlertModal((prev) => ({ ...prev, isOpen: true, title, message, type: "error" }));
  }, []);

  const clearAdvanceTimers = useCallback(() => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    if (earlyAdvanceTimerRef.current) {
      clearTimeout(earlyAdvanceTimerRef.current);
      earlyAdvanceTimerRef.current = null;
    }
  }, []);

  const loadParticipants = useCallback(
    async (sessionObj = null) => {
      // Guard against React click events being passed directly via onClick={loadParticipants}
      const validSessionObj =
        sessionObj &&
        typeof sessionObj === "object" &&
        "status" in sessionObj &&
        !("nativeEvent" in sessionObj)
          ? sessionObj
          : null;
      const currentSession = validSessionObj || sessionRef.current;
      console.log(
        "[TeacherControl] Loading participants for session:",
        sessionId,
        "mode:",
        currentSession?.mode,
      );

      const participantsWithTeams = await fetchSessionParticipantsWithTeams(
        sessionId,
        participantsRef.current,
      );

      setParticipants(participantsWithTeams);
      participantsRef.current = participantsWithTeams;
      return participantsWithTeams;
    },
    [sessionId],
  );

  const loadLiveAnswers = useCallback(
    async (questionId) => {
      if (!questionId) return;
      const data = await fetchLiveQuestionAnswers(sessionId, questionId);
      if (data !== null) {
        setLiveAnswers(data);
      }
    },
    [sessionId],
  );

  const loadSession = useCallback(async () => {
    try {
      const bundle = await fetchTeacherSessionBundle(sessionId);
      const loadedSession = bundle.session;
      if (!loadedSession) {
        throw new Error(tRef.current("errors.quizSessionNotFound"));
      }

      setSession(loadedSession);
      sessionRef.current = loadedSession;

      const loadedParticipants = bundle.participants;
      setParticipants(loadedParticipants);
      participantsRef.current = loadedParticipants;

      const quizData = bundle.quiz;
      if (!quizData) {
        throw new Error(tRef.current("errors.quizNotFound"));
      }
      setQuiz(quizData);

      const questionsData = bundle.questions;
      setQuestions(questionsData);
      questionsRef.current = questionsData;

      let orderedQuestions = questionsData;
      if (loadedSession.question_order) {
        orderedQuestions = loadedSession.question_order
          .map((id) => questionsData.find((q) => q.id === id))
          .filter(Boolean);
        setShuffledQuestions(orderedQuestions);
        setQuestionOrder(loadedSession.question_order);
      } else {
        setShuffledQuestions(questionsData);
        setQuestionOrder(questionsData.map((q) => q.id));
      }
      shuffledQuestionsRef.current = orderedQuestions;

      if (loadedSession.mode === "defuse") {
        const total = loadedSession.bomb_total_time || calculateTotalQuizTime(questionsData);
        const remaining =
          loadedSession.bomb_time_remaining !== null &&
          loadedSession.bomb_time_remaining !== undefined
            ? loadedSession.bomb_time_remaining
            : total;
        initializeBombTimer({
          totalTime: total,
          timeRemaining: remaining,
          penaltyInfo: loadedSession.bomb_penalty_info || null,
          exploded: Boolean(loadedSession.bomb_exploded),
        });

        if (
          loadedSession.status === "question_active" &&
          total > 0 &&
          remaining === 0 &&
          !loadedSession.bomb_exploded
        ) {
          markBombExploded();
          handleBombDetonation();
        }
      }

      let modeAlreadySelected = false;
      try {
        modeAlreadySelected = sessionStorage.getItem(`quizapp_mode_selected_${sessionId}`) === "1";
      } catch {
        // Ignore storage read errors
      }

      let activeQ = null;
      if (loadedSession.status === "waiting") {
        if (
          modeAlreadySelected ||
          (loadedSession.mode && loadedSession.mode !== "classic") ||
          Boolean(loadedSession.question_order) ||
          Boolean(loadedSession.randomize_answers) ||
          loadedParticipants.length > 0
        ) {
          setSelectedMode(loadedSession.mode || "classic");
          setShowModeSelection(false);
        }
      } else {
        setSelectedMode(loadedSession.mode || "classic");
        setShowModeSelection(false);

        if (
          loadedSession.status === "question_active" ||
          loadedSession.status === "showing_results"
        ) {
          const idx = loadedSession.current_question_index ?? 0;
          activeQ = orderedQuestions[idx] || null;
          setCurrentQuestion(activeQ);
          currentQuestionRef.current = activeQ;
        }
      }

      const themePromise = quizData.theme_id ? fetchThemeById(quizData.theme_id) : Promise.resolve(null);

      let answersPromise = Promise.resolve(null);
      if (loadedSession.status === "question_active" && activeQ) {
        setShowResults(false);
        const restoredTimeLimit = activeQ.time_limit || 30;
        restoreActiveQuestionTimer(restoredTimeLimit);
        answersPromise = loadLiveAnswers(activeQ.id);

        if (loadedSession.mode !== "defuse" && isMountedRef.current) {
          clearTimeout(autoAdvanceTimerRef.current);
          autoAdvanceTimerRef.current = setTimeout(() => {
            showQuestionResultsRef.current?.(loadedSession.current_question_index ?? 0);
          }, restoredTimeLimit * 1000);
        }
      } else if (loadedSession.status === "showing_results" && activeQ) {
        answersPromise = fetchQuestionResultsAnswers(sessionId, activeQ.id, { retry: false }).then(
          (answers) => {
            setQuestionResults(answers);
            setShowResults(true);
          },
        );
      }

      const [loadedTheme] = await Promise.all([themePromise, answersPromise]);
      setTheme(loadedTheme);
      setLoading(false);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  }, [
    sessionId,
    initializeBombTimer,
    markBombExploded,
    handleBombDetonation,
    restoreActiveQuestionTimer,
    loadLiveAnswers,
  ]);

  const selectMode = useCallback(
    async (mode) => {
      try {
        console.log("[TeacherControl] Selecting mode:", mode, "for session:", sessionId);

        const updateData = { mode };
        if (mode === "team") {
          updateData.allow_shared_device = allowSharedDevice;
          updateData.team_scoring_mode = teamScoringMode;
        } else if (mode === "defuse") {
          const total = calculateTotalQuizTime(questions);
          updateData.bomb_total_time = total;
          updateData.bomb_time_remaining = total;
          updateData.bomb_penalty_info = null;
          updateData.bomb_exploded = false;
          initializeBombTimer({
            totalTime: total,
            timeRemaining: total,
            penaltyInfo: null,
            exploded: false,
          });
        }

        if (randomizeQuestions) {
          const shuffled = shuffleArray(questions);
          const newOrder = shuffled.map((q) => q.id);
          updateData.question_order = newOrder;
          setShuffledQuestions(shuffled);
          setQuestionOrder(newOrder);
        }

        if (randomizeAnswers) {
          updateData.randomize_answers = true;
        }

        const { data, error: updateError } = await updateQuizSessionRow(sessionId, updateData, {
          select: true,
        });

        console.log("[TeacherControl] Mode update result:", { data, error: updateError });

        if (updateError) {
          console.error("[TeacherControl] Error updating mode:", updateError);
          showErrorAlert(
            tRef.current("common.error"),
            `${tRef.current("teacher.errorSettingMode")}: ${updateError.message}`,
          );
          return;
        }

        try {
          sessionStorage.setItem(`quizapp_mode_selected_${sessionId}`, "1");
        } catch {
          // Ignore storage write errors
        }
        setSelectedMode(mode);
        setShowModeSelection(false);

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
        setSession((prev) => (prev ? { ...prev, ...updatedFields } : prev));
        const updatedSession = { ...(sessionRef.current || {}), ...updatedFields };
        sessionRef.current = updatedSession;

        await loadParticipants(updatedSession);
      } catch (err) {
        console.error("[TeacherControl] Exception in selectMode:", err);
        showErrorAlert(
          tRef.current("common.error"),
          `${tRef.current("teacher.errorSettingMode")}: ${err.message}`,
        );
      }
    },
    [
      sessionId,
      allowSharedDevice,
      teamScoringMode,
      questions,
      randomizeQuestions,
      randomizeAnswers,
      initializeBombTimer,
      loadParticipants,
      showErrorAlert,
    ],
  );

  const startQuiz = useCallback(async () => {
    if (startingQuizRef.current) return;
    startingQuizRef.current = true;
    setStartingQuiz(true);
    try {
      console.log("[startQuiz] Starting quiz, sessionId:", sessionId);
      const { data: existingSession, error: checkError } = await fetchSessionForStart(sessionId);

      console.log("[startQuiz] Existing session check:", { existingSession, checkError });

      if (checkError) {
        console.error("[startQuiz] Failed to fetch session:", checkError);
        showErrorAlert(
          tRef.current("errors.errorStartingQuiz"),
          `${tRef.current("teacher.cannotAccessSession")}: ${checkError.message}`,
        );
        return;
      }

      const activeSession = sessionRef.current;
      const updateData = { status: "active" };

      if (activeSession?.mode === "defuse") {
        const total = bombTotalTimeRef.current || calculateTotalQuizTime(questionsRef.current);
        updateData.bomb_total_time = total;
        updateData.bomb_time_remaining = total;
        updateData.bomb_exploded = false;
        initializeBombTimer({
          totalTime: total,
          timeRemaining: total,
          penaltyInfo: null,
          exploded: false,
        });
      }

      if (!activeSession?.question_order && questionOrder) {
        updateData.question_order = questionOrder;
      }

      const { data, error: updateError } = await updateQuizSessionRow(sessionId, updateData, {
        select: true,
      });

      console.log("[startQuiz] Update result:", { data, error: updateError });

      if (updateError) {
        console.error("[startQuiz] Update error:", updateError);
        showErrorAlert(
          tRef.current("errors.errorStartingQuiz"),
          `${tRef.current("teacher.failedToStartQuiz")}: ${updateError.message}\n\n${tRef.current("teacher.details")}: ${JSON.stringify(updateError, null, 2)}`,
        );
        return;
      }

      setSession((prev) =>
        prev ? { ...prev, status: "active", question_order: questionOrder } : prev,
      );
      resetStartCountdown(5);

      clearTimeout(startQuizTimerRef.current);
      startQuizTimerRef.current = setTimeout(() => {
        showQuestionRef.current?.(0);
      }, 5000);
    } catch (err) {
      console.error("[startQuiz] Unexpected error:", err);
      showErrorAlert(
        tRef.current("common.error"),
        `${tRef.current("errors.errorStartingQuiz")}: ${err.message}`,
      );
    } finally {
      startingQuizRef.current = false;
      setStartingQuiz(false);
    }
  }, [sessionId, questionOrder, bombTotalTimeRef, initializeBombTimer, resetStartCountdown, showErrorAlert]);

  const showQuestion = useCallback(
    async (questionIndex) => {
      const questionsToUse =
        shuffledQuestionsRef.current.length > 0
          ? shuffledQuestionsRef.current
          : questionsRef.current;

      if (questionIndex >= questionsToUse.length) {
        await endQuizRef.current?.();
        return;
      }

      const guardSession = sessionRef.current;
      if (
        guardSession?.status === "question_active" &&
        guardSession?.current_question_index === questionIndex
      ) {
        console.warn("[TeacherControl] showQuestion re-entry blocked — question already active", {
          questionIndex,
        });
        return;
      }

      if (isTransitioningRef.current) return;
      isTransitioningRef.current = true;

      try {
        const question = questionsToUse[questionIndex];
        const activeMode = sessionRef.current?.mode;

        const { error: updateError } = await withTimeout(
          updateQuizSessionRow(sessionId, {
            current_question_index: questionIndex,
            status: "question_active",
          }),
        );

        if (updateError) throw updateError;

        clearAdvanceTimers();

        setCurrentQuestion(question);
        currentQuestionRef.current = question;
        setShowResults(false);
        setLiveAnswers([]);

        const useThinking = activeMode === "team" || activeMode === "defuse";
        prepareQuestionTimers({ useThinkingTime: useThinking });

        setSession((prev) =>
          prev
            ? {
                ...prev,
                current_question_index: questionIndex,
                status: "question_active",
              }
            : prev,
        );
        if (sessionRef.current) {
          sessionRef.current = {
            ...sessionRef.current,
            current_question_index: questionIndex,
            status: "question_active",
          };
        }

        const startActualTimer = () => {
          startActiveQuestionTimer(question.time_limit);

          if ((sessionRef.current?.mode || activeMode) !== "defuse") {
            clearTimeout(autoAdvanceTimerRef.current);
            autoAdvanceTimerRef.current = setTimeout(() => {
              showQuestionResultsRef.current?.(questionIndex);
            }, (question.time_limit + 4) * 1000);
          }
        };

        await loadLiveAnswers(question.id);

        if (useThinking) {
          clearTimeout(thinkingTimerRef.current);
          thinkingTimerRef.current = setTimeout(() => {
            startActualTimer();
          }, 5000);
        } else {
          startActualTimer();
        }
      } catch (err) {
        showErrorAlert(
          tRef.current("common.error"),
          `${tRef.current("teacher.errorShowingQuestion")}: ${err.message}`,
        );
      } finally {
        isTransitioningRef.current = false;
      }
    },
    [sessionId, clearAdvanceTimers, loadLiveAnswers, prepareQuestionTimers, startActiveQuestionTimer, showErrorAlert],
  );

  const showQuestionResults = useCallback(
    async (questionIndex) => {
      if (loadingResultsRef.current) return;
      loadingResultsRef.current = true;
      try {
        const currentSession = sessionRef.current;
        if (!currentSession) return;
        if (currentSession.current_question_index !== questionIndex) {
          console.warn("[TeacherControl] Stale showQuestionResults ignored", {
            timerIndex: questionIndex,
            sessionIndex: currentSession.current_question_index,
          });
          return;
        }

        const questionsToUse =
          shuffledQuestionsRef.current.length > 0
            ? shuffledQuestionsRef.current
            : questionsRef.current;
        const targetQuestion = questionsToUse[questionIndex];
        if (!targetQuestion) {
          console.warn("[TeacherControl] Question not found at index for results:", questionIndex);
          return;
        }

        const answers = await fetchQuestionResultsAnswers(sessionId, targetQuestion.id, {
          retry: true,
        });

        const latestSession = sessionRef.current;
        if (
          !latestSession ||
          latestSession.current_question_index !== questionIndex ||
          latestSession.status === "cancelled" ||
          latestSession.status === "completed"
        ) {
          return;
        }

        const updatePayload = { status: "showing_results" };

        if (latestSession.mode === "defuse") {
          const currentParticipants = participantsRef.current;
          const totalTakers =
            currentParticipants.length > 0 ? currentParticipants.length : answers.length;
          const incorrectCount = answers.filter((a) => !a.is_correct).length;
          const totalTime =
            bombTotalTimeRef.current || calculateTotalQuizTime(questionsRef.current);
          const penalty = calculateDefusePenalty(totalTakers, incorrectCount, totalTime);
          const updatedRemaining = Math.max(
            0,
            bombTimeRemainingRef.current - penalty.deductionSeconds,
          );

          applyDefusePenalty({
            penalty,
            timeRemaining: updatedRemaining,
            exploded: updatedRemaining <= 0,
          });

          updatePayload.bomb_time_remaining = updatedRemaining;
          updatePayload.bomb_penalty_info = penalty;

          if (updatedRemaining <= 0) {
            updatePayload.status = "completed";
            updatePayload.bomb_exploded = true;
          }
        }

        await retryWithBackoff(async () => {
          const { error: updateError } = await withTimeout(
            updateQuizSessionRow(sessionId, updatePayload),
            8000,
          );
          if (updateError) throw updateError;
        });

        setQuestionResults(answers);
        setShowResults(true);
        setSession((prev) => (prev ? { ...prev, ...updatePayload } : prev));
      } catch (err) {
        showErrorAlert(
          tRef.current("common.error"),
          `${tRef.current("teacher.errorLoadingResults")}: ${err.message}`,
        );
      } finally {
        loadingResultsRef.current = false;
      }
    },
    [sessionId, bombTotalTimeRef, bombTimeRemainingRef, applyDefusePenalty, showErrorAlert],
  );

  const handleShowResults = useCallback(() => {
    clearAdvanceTimers();
    const cqi = sessionRef.current?.current_question_index ?? 0;
    showQuestionResults(cqi);
  }, [clearAdvanceTimers, showQuestionResults]);

  const nextQuestion = useCallback(async () => {
    try {
      const dbIndex = await fetchCurrentQuestionIndex(sessionId);
      const cqi = dbIndex ?? sessionRef.current?.current_question_index ?? 0;
      showQuestion(cqi + 1);
    } catch {
      const cqi = sessionRef.current?.current_question_index ?? 0;
      showQuestion(cqi + 1);
    }
  }, [sessionId, showQuestion]);

  const endQuiz = useCallback(
    async (status = "completed") => {
      if (endingQuizRef.current) return;
      endingQuizRef.current = true;
      setEndingQuiz(true);
      try {
        await updateQuizSessionRow(sessionId, { status });

        if (sessionRef.current?.mode === "team") {
          await attributeSharedDeviceScores(sessionId);
          await triggerLegacyTeamCleanup(sessionId);
        }

        setSession((prev) => (prev ? { ...prev, status } : prev));
      } catch (err) {
        showErrorAlert("Error", `Error ending quiz: ${err.message}`);
      } finally {
        endingQuizRef.current = false;
        setEndingQuiz(false);
      }
    },
    [sessionId, showErrorAlert],
  );

  const closeSession = useCallback(
    (onComplete) => {
      setConfirmModal((prev) => ({
        ...prev,
        isOpen: true,
        title: "End Session",
        message: "Are you sure you want to end this session? This will cancel the quiz for all students.",
        onConfirm: async () => {
          setConfirmModal((prevConfirm) => ({ ...prevConfirm, isOpen: false }));
          await endQuiz("cancelled");
          if (onComplete) onComplete();
        },
      }));
    },
    [endQuiz],
  );

  const reloadSession = useCallback(async () => {
    setLoading(true);
    setError(null);
    await loadSession();
  }, [loadSession]);

  useEffect(() => {
    showQuestionResultsRef.current = showQuestionResults;
    showQuestionRef.current = showQuestion;
    endQuizRef.current = endQuiz;
  });

  // Main session load, multiplexed Realtime subscription, and conditional fallback polling
  useEffect(() => {
    if (!sessionId) return;

    isMountedRef.current = true;
    realtimeStatusRef.current = null;
    Promise.resolve().then(() => {
      if (isMountedRef.current) {
        loadSession();
      }
    });

    const runFallbackSync = async () => {
      if (!isMountedRef.current) return;
      if (typeof document !== "undefined" && document.hidden) return;

      const currentSession = sessionRef.current;
      if (
        !currentSession ||
        currentSession.status === "completed" ||
        currentSession.status === "cancelled"
      ) {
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

      try {
        const data = await fetchSessionSyncState(sessionId);
        if (
          isMountedRef.current &&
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
              : prev,
          );
        }
      } catch (err) {
        console.warn("[TeacherControl] Session heal poll failed:", err.message);
      }
    };

    const scheduleFallbackPoll = (delayOverride = null) => {
      clearTimeout(pollTimerRef.current);
      if (!isMountedRef.current) return;
      const delay = delayOverride ?? (realtimeStatusRef.current === "SUBSCRIBED" ? 30000 : 5000);
      pollTimerRef.current = setTimeout(async () => {
        if (!isMountedRef.current) return;
        await runFallbackSync();
        scheduleFallbackPoll();
      }, delay);
    };

    const cleanupSubscription = subscribeToTeacherSession(sessionId, {
      onParticipantChange: (payload) => {
        console.log("[TeacherControl] Participant change:", payload.eventType);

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
              const next = sortParticipantsByScore(
                prev.map((p) => (p.id === updatedRow.id ? { ...p, ...updatedRow } : p)),
              );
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
      },

      onQuizAnswerInsert: (payload) => {
        const newAnswer = payload.new;
        if (!newAnswer) return;

        console.log("[TeacherControl] New answer for question:", newAnswer.question_id);

        const activeQuestion = currentQuestionRef.current;
        if (activeQuestion && newAnswer.question_id === activeQuestion.id) {
          setLiveAnswers((prev) => {
            const duplicate = prev.some(
              (a) =>
                (newAnswer.id && a.id === newAnswer.id) ||
                (a.participant_id === newAnswer.participant_id &&
                  a.question_id === newAnswer.question_id),
            );
            if (duplicate) return prev;
            return [...prev, newAnswer];
          });
        }

        const matchingParticipant = participantsRef.current.find(
          (p) => p.id === newAnswer.participant_id,
        );

        if (!matchingParticipant) {
          clearTimeout(loadParticipantsTimerRef.current);
          loadParticipantsTimerRef.current = setTimeout(() => loadParticipants(), 500);
        } else {
          const dedupKey = newAnswer.id || `${newAnswer.participant_id}:${newAnswer.question_id}`;
          const pointsEarned = Number(newAnswer.points_earned || 0);
          if (
            pointsEarned > 0 &&
            !serverUpdatedParticipantsRef.current.has(newAnswer.participant_id) &&
            !appliedAnswerScoreIdsRef.current.has(dedupKey)
          ) {
            appliedAnswerScoreIdsRef.current.add(dedupKey);
            setParticipants((prev) => {
              const next = sortParticipantsByScore(
                prev.map((p) =>
                  p.id === newAnswer.participant_id
                    ? { ...p, score: (p.score || 0) + pointsEarned }
                    : p,
                ),
              );
              participantsRef.current = next;
              return next;
            });
          }
        }
      },

      onSessionUpdate: (payload) => {
        console.log(
          "[TeacherControl] Session state updated via realtime:",
          payload.new?.status,
          "cqi:",
          payload.new?.current_question_index,
        );
        if (payload.new) {
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  current_question_index: payload.new.current_question_index,
                  status: payload.new.status,
                  bomb_total_time: payload.new.bomb_total_time,
                  bomb_time_remaining: payload.new.bomb_time_remaining,
                  bomb_penalty_info: payload.new.bomb_penalty_info,
                  bomb_exploded: payload.new.bomb_exploded,
                }
              : prev,
          );
          syncBombFromSessionUpdate(payload.new);
        }
      },

      onStatusChange: (status) => {
        realtimeStatusRef.current = status;
        if (!isMountedRef.current) return;
        if (status === "SUBSCRIBED") {
          scheduleFallbackPoll(30000);
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          scheduleFallbackPoll(5000);
        }
      },
    });

    scheduleFallbackPoll(5000);

    const handleVisibilityChange = () => {
      if (!isMountedRef.current || document.hidden) return;
      if (realtimeStatusRef.current !== "SUBSCRIBED") {
        runFallbackSync();
        scheduleFallbackPoll(5000);
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      isMountedRef.current = false;
      realtimeStatusRef.current = null;
      cleanupSubscription();
      clearTimeout(pollTimerRef.current);
      clearTimeout(loadParticipantsTimerRef.current);
      clearTimeout(autoAdvanceTimerRef.current);
      clearTimeout(earlyAdvanceTimerRef.current);
      clearTimeout(startQuizTimerRef.current);
      clearTimeout(thinkingTimerRef.current);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [sessionId, loadSession, loadParticipants, loadLiveAnswers, syncBombFromSessionUpdate]);

  const backgroundConfig = useMemo(() => {
    const hasThemeBg = Boolean(theme?.background_image_url);
    const hasThemeColors = Boolean(theme && (theme.primary_color || theme.secondary_color));
    const effectiveTheme =
      hasThemeBg || hasThemeColors
        ? theme
        : quiz?.background_image_url
          ? { background_image_url: quiz.background_image_url }
          : theme;
    return resolveBackgroundConfig(effectiveTheme, "#7C3AED", "#2563EB");
  }, [theme, quiz]);

  return {
    // Session state
    session,
    quiz,
    questions,
    shuffledQuestions,
    participants,
    teams,
    theme,
    currentQuestion,
    questionOrder,
    showResults,
    questionResults,
    liveAnswers,
    loading,
    error,
    showModeSelection,
    selectedMode,
    isThinkingTime,
    countdownValue,
    questionTimeRemaining,
    allStudentsAnswered,
    showAnswers,
    answerRevealCountdown,
    alertModal,
    confirmModal,
    showAssignModal,
    allowSharedDevice,
    teamScoringMode,
    randomizeQuestions,
    randomizeAnswers,
    startingQuiz,
    endingQuiz,
    backgroundConfig,
    bombTotalTime,
    bombTimeRemaining,
    bombPenaltyInfo,
    bombExploded,

    // Setters needed by UI
    setAlertModal,
    setConfirmModal,
    setShowAssignModal,
    setAllowSharedDevice,
    setTeamScoringMode,
    setRandomizeQuestions,
    setRandomizeAnswers,

    // Actions
    selectMode,
    startQuiz,
    showQuestion,
    handleShowResults,
    nextQuestion,
    endQuiz,
    closeSession,
    loadParticipants,
    reloadSession,
  };
}
