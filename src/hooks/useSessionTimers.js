import { useState, useEffect, useRef, useCallback } from "react";

/**
 * Manages all countdown timers for a live teacher quiz session:
 * - pre-quiz 5s start countdown
 * - team/defuse 5s thinking countdown
 * - 4s answer-reveal countdown
 * - active question timer
 * - defuse mode master bomb countdown
 *
 * Interval effects depend only on boolean activation flags to avoid interval churn.
 */
export default function useSessionTimers({
  sessionStatus,
  sessionMode,
  hasCurrentQuestion,
  allStudentsAnswered,
  onBombDetonate,
}) {
  const [isThinkingTime, setIsThinkingTime] = useState(false);
  const [countdownValue, setCountdownValue] = useState(5);
  const [questionTimeRemaining, setQuestionTimeRemaining] = useState(0);
  const [showAnswers, setShowAnswers] = useState(false);
  const [answerRevealCountdown, setAnswerRevealCountdown] = useState(4);

  const [bombTotalTime, setBombTotalTime] = useState(0);
  const [bombTimeRemaining, setBombTimeRemaining] = useState(0);
  const [bombPenaltyInfo, setBombPenaltyInfo] = useState(null);
  const [bombExploded, setBombExploded] = useState(false);

  const questionTimeRemainingRef = useRef(0);
  const bombTimeRemainingRef = useRef(0);
  const bombTotalTimeRef = useRef(0);
  const answerRevealCountdownRef = useRef(4);
  const bombExplodedRef = useRef(false);
  const onBombDetonateRef = useRef(onBombDetonate);

  useEffect(() => {
    onBombDetonateRef.current = onBombDetonate;
  }, [onBombDetonate]);

  useEffect(() => {
    questionTimeRemainingRef.current = questionTimeRemaining;
  }, [questionTimeRemaining]);

  useEffect(() => {
    bombTimeRemainingRef.current = bombTimeRemaining;
  }, [bombTimeRemaining]);

  useEffect(() => {
    bombTotalTimeRef.current = bombTotalTime;
  }, [bombTotalTime]);

  useEffect(() => {
    answerRevealCountdownRef.current = answerRevealCountdown;
  }, [answerRevealCountdown]);

  useEffect(() => {
    bombExplodedRef.current = bombExploded;
  }, [bombExploded]);

  const isBombTimerActive =
    sessionMode === "defuse" &&
    sessionStatus === "question_active" &&
    !isThinkingTime &&
    !allStudentsAnswered &&
    showAnswers &&
    bombTimeRemaining > 0 &&
    !bombExploded;

  useEffect(() => {
    if (!isBombTimerActive) return;

    const timer = setInterval(() => {
      const next = Math.max(0, bombTimeRemainingRef.current - 1);
      bombTimeRemainingRef.current = next;
      setBombTimeRemaining(next);

      if (next === 0 && !bombExplodedRef.current) {
        bombExplodedRef.current = true;
        setBombExploded(true);
        onBombDetonateRef.current?.();
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [isBombTimerActive]);

  const isStartCountdownActive =
    sessionStatus === "active" && !hasCurrentQuestion && countdownValue > 0;

  useEffect(() => {
    if (!isStartCountdownActive) return;

    const timer = setInterval(() => {
      setCountdownValue((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [isStartCountdownActive]);

  const isThinkingTimerActive =
    sessionStatus === "question_active" && isThinkingTime && questionTimeRemaining > 0;

  useEffect(() => {
    if (!isThinkingTimerActive) return;

    const timer = setInterval(() => {
      const next = Math.max(0, questionTimeRemainingRef.current - 1);
      questionTimeRemainingRef.current = next;
      setQuestionTimeRemaining(next);
    }, 1000);

    return () => clearInterval(timer);
  }, [isThinkingTimerActive]);

  const isQuestionTimerActive =
    sessionStatus === "question_active" &&
    !isThinkingTime &&
    questionTimeRemaining > 0 &&
    !allStudentsAnswered &&
    showAnswers;

  useEffect(() => {
    if (!isQuestionTimerActive) return;

    const timer = setInterval(() => {
      const next = Math.max(0, questionTimeRemainingRef.current - 1);
      questionTimeRemainingRef.current = next;
      setQuestionTimeRemaining(next);
    }, 1000);

    return () => clearInterval(timer);
  }, [isQuestionTimerActive]);

  const isRevealCountdownActive =
    sessionStatus === "question_active" &&
    hasCurrentQuestion &&
    !isThinkingTime &&
    !showAnswers &&
    answerRevealCountdown > 0;

  useEffect(() => {
    if (!isRevealCountdownActive) return;

    const timer = setInterval(() => {
      const next = Math.max(0, answerRevealCountdownRef.current - 1);
      answerRevealCountdownRef.current = next;
      setAnswerRevealCountdown(next);
      if (next === 0) {
        setShowAnswers(true);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [isRevealCountdownActive]);

  const resetStartCountdown = useCallback((seconds = 5) => {
    setCountdownValue(seconds);
  }, []);

  const prepareQuestionTimers = useCallback(({ useThinkingTime }) => {
    setShowAnswers(false);
    answerRevealCountdownRef.current = 4;
    setAnswerRevealCountdown(4);

    if (useThinkingTime) {
      setIsThinkingTime(true);
      questionTimeRemainingRef.current = 5;
      setQuestionTimeRemaining(5);
    } else {
      setIsThinkingTime(false);
    }
  }, []);

  const startActiveQuestionTimer = useCallback((timeLimit) => {
    setIsThinkingTime(false);
    questionTimeRemainingRef.current = timeLimit;
    setQuestionTimeRemaining(timeLimit);
  }, []);

  const restoreActiveQuestionTimer = useCallback((timeLimit) => {
    setIsThinkingTime(false);
    setShowAnswers(true);
    answerRevealCountdownRef.current = 0;
    setAnswerRevealCountdown(0);
    questionTimeRemainingRef.current = timeLimit;
    setQuestionTimeRemaining(timeLimit);
  }, []);

  const initializeBombTimer = useCallback(
    ({ totalTime, timeRemaining, penaltyInfo = null, exploded = false }) => {
      bombTotalTimeRef.current = totalTime;
      bombTimeRemainingRef.current = timeRemaining;
      bombExplodedRef.current = Boolean(exploded);

      setBombTotalTime(totalTime);
      setBombTimeRemaining(timeRemaining);
      setBombPenaltyInfo(penaltyInfo);
      setBombExploded(Boolean(exploded));
    },
    [],
  );

  const applyDefusePenalty = useCallback(({ penalty, timeRemaining, exploded }) => {
    bombTimeRemainingRef.current = timeRemaining;
    setBombPenaltyInfo(penalty);
    setBombTimeRemaining(timeRemaining);

    if (exploded) {
      bombExplodedRef.current = true;
      setBombExploded(true);
    }
  }, []);

  const markBombExploded = useCallback(() => {
    bombExplodedRef.current = true;
    bombTimeRemainingRef.current = 0;
    setBombExploded(true);
    setBombTimeRemaining(0);
  }, []);

  const syncBombFromSessionUpdate = useCallback((sessionUpdate) => {
    if (!sessionUpdate) return;

    if (
      sessionUpdate.bomb_time_remaining !== undefined &&
      sessionUpdate.bomb_time_remaining !== null
    ) {
      bombTimeRemainingRef.current = sessionUpdate.bomb_time_remaining;
      setBombTimeRemaining(sessionUpdate.bomb_time_remaining);
    }
    if (sessionUpdate.bomb_total_time) {
      bombTotalTimeRef.current = sessionUpdate.bomb_total_time;
      setBombTotalTime(sessionUpdate.bomb_total_time);
    }
    if (sessionUpdate.bomb_penalty_info) {
      setBombPenaltyInfo(sessionUpdate.bomb_penalty_info);
    }
    if (sessionUpdate.bomb_exploded !== undefined) {
      const nextExploded = Boolean(sessionUpdate.bomb_exploded);
      bombExplodedRef.current = nextExploded;
      setBombExploded(nextExploded);
    }
  }, []);

  return {
    countdownValue,
    isThinkingTime,
    thinkingCountdown: isThinkingTime ? questionTimeRemaining : 0,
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
  };
}
