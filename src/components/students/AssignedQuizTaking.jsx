import { useState, useEffect, useRef, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { supabase } from "../../supabaseClient";
import { ChevronLeft, ChevronRight, Clock, AlertTriangle, CheckCircle, XCircle, Send, Loader2, Heart, Spade, Diamond, Club, Calendar } from "lucide-react";
import AlertModal from "../common/AlertModal";
import ConfirmModal from "../common/ConfirmModal";
import AutoPlayVideo from "../common/AutoPlayVideo";

// Answer button styles (same as StudentQuiz)
const answerStyles = [
  { bg: "bg-red-500", hover: "hover:bg-red-600", ring: "ring-red-300", icon: Heart },
  { bg: "bg-blue-500", hover: "hover:bg-blue-600", ring: "ring-blue-300", icon: Spade },
  { bg: "bg-yellow-500", hover: "hover:bg-yellow-600", ring: "ring-yellow-300", icon: Diamond },
  { bg: "bg-green-500", hover: "hover:bg-green-600", ring: "ring-green-300", icon: Club },
];

function readSavedExpiredQuestions(assignmentId) {
  if (!assignmentId) return {};
  try {
    const saved = sessionStorage.getItem(`quizapp_expired_assignment_q_${assignmentId}`);
    return saved ? JSON.parse(saved) : {};
  } catch {
    return {};
  }
}

export default function AssignedQuizTaking({ assignmentId, setView, viewResults = false }) {
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const [assignment, setAssignment] = useState(null);
  const [quiz, setQuiz] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState({}); // { questionId: { optionIndex, isCorrect, timeTaken } }
  const submittingRef = useRef({});
  const submitQuizRef = useRef(null);
  const timeLeftRef = useRef(null);
  const [expiredQuestions, setExpiredQuestions] = useState(() => readSavedExpiredQuestions(assignmentId));
  const [syncedAssignmentId, setSyncedAssignmentId] = useState(assignmentId);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [startTime, setStartTime] = useState(null);
  const [showResults, setShowResults] = useState(viewResults);
  const [alertModal, setAlertModal] = useState({ isOpen: false, title: "", message: "", type: "info" });
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, title: "", message: "", onConfirm: null });
  const [deadlineRemaining, setDeadlineRemaining] = useState(null);
  const [timeLeft, setTimeLeft] = useState(null); // Per-question timer
  const [showOptions, setShowOptions] = useState(false); // Valid for "Read Time"
  const [syncedQuestionPhaseKey, setSyncedQuestionPhaseKey] = useState("");

  if (syncedAssignmentId !== assignmentId) {
    setSyncedAssignmentId(assignmentId);
    setExpiredQuestions(readSavedExpiredQuestions(assignmentId));
    setSyncedQuestionPhaseKey("");
  }

  const activeQuestion = questions[currentQuestionIndex] || null;
  const activeQuestionId = activeQuestion?.id ?? null;
  const isActiveQuestionAnswered = Boolean(activeQuestionId && answers[activeQuestionId]);
  const isActiveQuestionExpired = Boolean(activeQuestionId && expiredQuestions[activeQuestionId]);
  const questionPhaseKey = activeQuestionId
    ? `${activeQuestionId}:${isActiveQuestionAnswered ? "a" : isActiveQuestionExpired ? "e" : "p"}`
    : "";

  if (syncedQuestionPhaseKey !== questionPhaseKey) {
    setSyncedQuestionPhaseKey(questionPhaseKey);
    if (!activeQuestion) {
      setShowOptions(false);
      setTimeLeft(null);
    } else if (!isActiveQuestionAnswered && !isActiveQuestionExpired) {
      setShowOptions(false);
      setTimeLeft(activeQuestion.time_limit || 20);
    } else if (isActiveQuestionExpired && !isActiveQuestionAnswered) {
      setShowOptions(true);
      setTimeLeft(0);
    } else {
      setShowOptions(true);
      setTimeLeft(null);
    }
  }

  useEffect(() => {
    timeLeftRef.current = timeLeft;
  }, [timeLeft]);

  const fetchOrderedAssignmentQuestions = useCallback(async (assignmentData) => {
    const questionOrder = assignmentData.question_order || [];
    let { data: questionsData, error: questionsError } = await supabase.rpc(
      "get_student_assignment_questions",
      { p_assignment_id: assignmentData.id }
    );

    if (questionsError && (questionsError.code === "42883" || questionsError.code === "PGRST202")) {
      if (questionOrder.length > 0) {
        const fallback = await supabase
          .from("questions")
          .select("*")
          .in("id", questionOrder);
        questionsData = fallback.data;
        questionsError = fallback.error;
      } else {
        questionsData = [];
        questionsError = null;
      }

      if (!questionsError && (!questionsData || questionsData.length === 0) && assignmentData.quiz_id) {
        const allFallback = await supabase
          .from("questions")
          .select("*")
          .eq("quiz_id", assignmentData.quiz_id)
          .order("order_index", { ascending: true });
        questionsData = allFallback.data;
        questionsError = allFallback.error;
      }
    }

    if (questionsError) throw questionsError;

    const rawQuestions = questionsData || [];
    let sortedQuestions = questionOrder.length > 0
      ? questionOrder.map(id => rawQuestions.find(q => q.id === id)).filter(Boolean)
      : rawQuestions;

    if (sortedQuestions.length === 0 && rawQuestions.length > 0) {
      sortedQuestions = rawQuestions;
    }

    return sortedQuestions;
  }, []);

  const loadCompletedResults = useCallback(async (assignmentData) => {
    // Load questions and answers for results view
    const sortedQuestions = await fetchOrderedAssignmentQuestions(assignmentData);
    setQuestions(sortedQuestions);

    const { data: existingAnswers } = await supabase
      .from("assignment_answers")
      .select("*")
      .eq("assignment_id", assignmentData.id);

    if (existingAnswers) {
      const answersMap = {};
      existingAnswers.forEach(a => {
        answersMap[a.question_id] = {
          optionIndex: a.selected_option_index,
          isCorrect: a.is_correct,
          timeTaken: a.time_taken,
          pointsEarned: a.points_earned
        };
      });
      setAnswers(answersMap);
    }
  }, [fetchOrderedAssignmentQuestions]);

  const loadAssignment = useCallback(async () => {
    setLoading(true);
    try {
      // Fetch assignment with quiz data
      const { data: assignmentData, error: assignmentError } = await supabase
        .from("quiz_assignments")
        .select(`
          *,
          quizzes (
            id,
            title,
            is_survey,
            category_id,
            theme_id,
            categories (
              name
            ),
            themes (
              primary_color,
              secondary_color,
              background_image_url
            )
          )
        `)
        .eq("id", assignmentId)
        .single();

      if (assignmentError) throw assignmentError;

      // Check if deadline passed
      if (new Date(assignmentData.deadline) < new Date() && assignmentData.status !== "completed") {
        setError(t("assignedQuiz.deadlinePassed", "The deadline for this quiz has passed."));
        setLoading(false);
        return;
      }

      setAssignment(assignmentData);
      setQuiz(assignmentData.quizzes);

      // If already completed, show results
      if (assignmentData.status === "completed" || viewResults) {
        await loadCompletedResults(assignmentData);
        setShowResults(true);
        setLoading(false);
        return;
      }

      // Fetch questions in the stored order
      const sortedQuestions = await fetchOrderedAssignmentQuestions(assignmentData);

      if (sortedQuestions.length === 0) {
        setError(t("assignedQuiz.noQuestions", "This quiz has no questions or you don't have permission to view them."));
        setLoading(false);
        return;
      }

      setQuestions(sortedQuestions);

      // Load any existing answers (for resuming)
      const { data: existingAnswers, error: answersError } = await supabase
        .from("assignment_answers")
        .select("*")
        .eq("assignment_id", assignmentId);

      if (!answersError && existingAnswers) {
        const answersMap = {};
        existingAnswers.forEach(a => {
          answersMap[a.question_id] = {
            optionIndex: a.selected_option_index,
            isCorrect: a.is_correct,
            timeTaken: a.time_taken,
            pointsEarned: a.points_earned
          };
        });
        setAnswers(answersMap);
      }

      // Update status to in_progress if pending
      if (assignmentData.status === "pending") {
        await supabase
          .from("quiz_assignments")
          .update({ status: "in_progress", started_at: new Date().toISOString() })
          .eq("id", assignmentId);
      }

      // Set start times and clamp currentQuestionIndex within valid bounds
      const safeIndex = Math.min(
        Math.max(0, assignmentData.current_question_index || 0),
        Math.max(0, sortedQuestions.length - 1)
      );
      setStartTime(assignmentData.started_at ? new Date(assignmentData.started_at) : new Date());
      setCurrentQuestionIndex(safeIndex);

      // Initialize timeLeft for the first loaded question if not answered
      const firstQ = sortedQuestions[safeIndex];
      if (firstQ) {
        const isAnswered = existingAnswers?.some(a => a.question_id === firstQ.id);
        if (!isAnswered) {
          setShowOptions(false);
          setTimeLeft(firstQ.time_limit || 20);
        } else {
          setShowOptions(true);
        }
      }

    } catch (err) {
      console.error("Error loading assignment:", err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [assignmentId, viewResults, t, loadCompletedResults, fetchOrderedAssignmentQuestions]);

  useEffect(() => {
    if (!assignmentId) return undefined;

    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        loadAssignment();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [assignmentId, loadAssignment]);

  // Deadline countdown timer (30s ticks when >2 min remain, 1s ticks in final 2 min, paused when hidden)
  useEffect(() => {
    if (loading || !assignment?.deadline || showResults || submitting) return;

    const deadlineMs = new Date(assignment.deadline).getTime();
    if (!Number.isFinite(deadlineMs)) return;

    let timerId = null;
    let cancelled = false;
    const TWO_MINUTES_MS = 2 * 60 * 1000;
    const COARSE_TICK_MS = 30 * 1000;
    const FINE_TICK_MS = 1000;

    const scheduleNext = (diff) => {
      if (cancelled) return;
      if (typeof document !== "undefined" && document.hidden) return;
      const delay =
        diff > TWO_MINUTES_MS
          ? Math.min(COARSE_TICK_MS, Math.max(FINE_TICK_MS, diff - TWO_MINUTES_MS))
          : FINE_TICK_MS;
      timerId = setTimeout(tick, delay);
    };

    const tick = () => {
      if (cancelled) return;
      const diff = deadlineMs - Date.now();

      if (diff <= 0) {
        setDeadlineRemaining(0);
        // Auto-submit using ref so latest answers/questions/startTime are used
        submitQuizRef.current?.();
        return;
      }

      setDeadlineRemaining(diff);
      scheduleNext(diff);
    };

    const handleVisibilityChange = () => {
      if (cancelled) return;
      if (timerId) {
        clearTimeout(timerId);
        timerId = null;
      }
      if (!document.hidden) {
        tick();
      }
    };

    tick();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [loading, assignment?.deadline, showResults, submitting]);

  // Reading Delay Timer: reveal options after 3 seconds on unanswered, non-expired questions
  const inReadingPhase = Boolean(
    activeQuestionId && !isActiveQuestionAnswered && !isActiveQuestionExpired && !showOptions && !showResults
  );
  useEffect(() => {
    if (!inReadingPhase) return undefined;

    const delay = setTimeout(() => {
      setShowOptions(true);
    }, 3000); // 3 seconds reading time

    return () => clearTimeout(delay);
  }, [inReadingPhase, activeQuestionId]);

  // Countdown Effect (does not tear down on every tick) + persist question expiration on 0
  const countdownActive = showOptions && !showResults && timeLeft !== null && timeLeft > 0;
  useEffect(() => {
    if (!countdownActive || !activeQuestionId) return undefined;

    const timer = setInterval(() => {
      const nextVal = (timeLeftRef.current ?? 0) - 1;
      if (nextVal <= 0) {
        clearInterval(timer);
        timeLeftRef.current = 0;
        setTimeLeft(0);
        setExpiredQuestions((prev) => {
          if (prev[activeQuestionId]) return prev;
          const next = { ...prev, [activeQuestionId]: true };
          try {
            sessionStorage.setItem(`quizapp_expired_assignment_q_${assignmentId}`, JSON.stringify(next));
          } catch {
            // Ignore storage error
          }
          return next;
        });
      } else {
        timeLeftRef.current = nextVal;
        setTimeLeft(nextVal);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [countdownActive, activeQuestionId, assignmentId]);

  const handleSelectOption = async (questionId, optionIndex) => {
    if (showResults) return;

    // Block if time ran out or question already expired
    if ((timeLeft === 0 || expiredQuestions[questionId]) && !answers[questionId]) return;
    // Block if options are hidden
    if (!showOptions) return;
    // Prevent spam-tapping: block re-entry before React state updates
    if (submittingRef.current[questionId]) return;
    submittingRef.current[questionId] = true;

    const question = questions.find(q => q.id === questionId);
    if (!question) {
      submittingRef.current[questionId] = false;
      return;
    }

    const isSurvey = Boolean(quiz?.is_survey);

    // Calculate time taken for this question
    // If strict timer, valid time taken is (TimeLimit - timeLeft)
    const timeLimit = question.time_limit || 20; // Default
    const validTimeLeft = timeLeft === null ? 0 : timeLeft;
    const timeTaken = Math.max(0, timeLimit - validTimeLeft);

    const previousAnswer = answers[questionId];
    const previousTimeLeft = timeLeft;

    // Stop the timer
    setTimeLeft(null);

    try {
      const { data: rpcResult, error: rpcError } = await supabase.rpc(
        "submit_assignment_answer",
        {
          p_assignment_id: assignmentId,
          p_question_id: questionId,
          p_selected_option_index: optionIndex,
          p_time_taken: timeTaken,
        }
      );

      if (rpcError) {
        if (rpcError.code === "42883" || rpcError.code === "PGRST202") {
          const isCorrect = isSurvey ? false : (question.options[optionIndex]?.is_correct || false);
          const points = !isSurvey && isCorrect ? (question.points || 100) : 0;

          const { error: upsertError } = await supabase
            .from("assignment_answers")
            .upsert({
              assignment_id: assignmentId,
              question_id: questionId,
              selected_option_index: optionIndex,
              is_correct: isCorrect,
              points_earned: points,
              time_taken: timeTaken,
              answered_at: new Date().toISOString()
            }, {
              onConflict: "assignment_id,question_id"
            });

          if (upsertError) throw upsertError;

          setAnswers(prev => ({
            ...prev,
            [questionId]: {
              optionIndex,
              isCorrect,
              timeTaken,
              pointsEarned: points,
            }
          }));
          return;
        }
        throw rpcError;
      }

      const res = Array.isArray(rpcResult) ? rpcResult[0] : rpcResult;
      const serverIsCorrect = isSurvey ? false : Boolean(res?.is_correct);
      const serverPoints = isSurvey ? 0 : (typeof res?.points_earned === "number" ? res.points_earned : 0);

      setAnswers(prev => ({
        ...prev,
        [questionId]: {
          optionIndex,
          isCorrect: serverIsCorrect,
          timeTaken,
          pointsEarned: serverPoints,
        }
      }));

      if (!isSurvey && typeof res?.correct_option_index === "number") {
        const correctIdx = res.correct_option_index;
        setQuestions(prev =>
          prev.map(q => {
            if (q.id !== questionId || !Array.isArray(q.options)) return q;
            if (q.options[correctIdx]?.is_correct === true) return q;
            return {
              ...q,
              options: q.options.map((opt, idx) =>
                idx === correctIdx ? { ...opt, is_correct: true } : opt
              ),
            };
          })
        );
      }
    } catch (err) {
      console.error("Error saving answer:", err);
      submittingRef.current[questionId] = false;
      setTimeLeft(previousTimeLeft);
      setAnswers(prev => {
        const next = { ...prev };
        if (previousAnswer) next[questionId] = previousAnswer;
        else delete next[questionId];
        return next;
      });
      setAlertModal({
        isOpen: true,
        title: t("common.error", "Error"),
        message: t("errors.errorSubmittingAnswer", "Error submitting answer") + ": " + (err?.message || ""),
        type: "error"
      });
    }
  };

  const goToQuestion = async (index) => {
    if (index < 0 || index >= questions.length) return;

    setCurrentQuestionIndex(index);
    // setQuestionStartTime will be handled by the effect when options are shown

    // Update progress in database
    await supabase
      .from("quiz_assignments")
      .update({ current_question_index: index })
      .eq("id", assignmentId);
  };

  const handleSubmit = async (autoSubmit = false) => {
    if (!autoSubmit) {
      const unansweredCount = questions.length - Object.keys(answers).length;
      if (unansweredCount > 0) {
        setConfirmModal({
          isOpen: true,
          title: t("assignedQuiz.unansweredQuestions", "Unanswered Questions"),
          message: t("assignedQuiz.unansweredWarning", { count: unansweredCount, defaultValue: "You have {{count}} unanswered questions. Are you sure you want to submit?" }),
          onConfirm: () => {
            setConfirmModal((prev) => ({ ...prev, isOpen: false }));
            submitQuiz();
          }
        });
        return;
      }
    }

    await submitQuiz();
  };

  const submitQuiz = async () => {
    setSubmitting(true);
    try {
      const isSurvey = Boolean(quiz?.is_survey);
      const totalTime = startTime ? Math.floor((Date.now() - startTime.getTime()) / 1000) : 0;

      let totalScore = 0;
      let correctAnswers = 0;
      let completedAt = new Date().toISOString();

      const { data: completeResult, error: completeError } = await supabase.rpc(
        "complete_assignment",
        { p_assignment_id: assignmentId, p_time_taken: totalTime }
      );

      if (completeError) {
        if (completeError.code === "42883" || completeError.code === "PGRST202") {
          // Legacy fallback when Part 1 RPC is not deployed yet
          totalScore = isSurvey
            ? 0
            : Object.entries(answers).reduce((sum, [qId, a]) => {
                if (typeof a.pointsEarned === 'number') return sum + a.pointsEarned;
                if (a.isCorrect) {
                  const q = questions.find(q => q.id === qId);
                  return sum + (q?.points || 100);
                }
                return sum;
              }, 0);
          correctAnswers = isSurvey
            ? 0
            : Object.values(answers).filter(a => a.isCorrect).length;

          const { error: updateError } = await supabase
            .from("quiz_assignments")
            .update({
              status: "completed",
              completed_at: completedAt,
              score: totalScore,
              correct_answers: correctAnswers,
              time_taken: totalTime
            })
            .eq("id", assignmentId);

          if (updateError) throw updateError;
        } else {
          throw completeError;
        }
      } else {
        const res = Array.isArray(completeResult) ? completeResult[0] : completeResult;
        totalScore = isSurvey ? 0 : (res?.score ?? 0);
        correctAnswers = isSurvey ? 0 : (res?.correct_answers ?? 0);
        completedAt = res?.completed_at || completedAt;

        try {
          const refreshedQuestions = await fetchOrderedAssignmentQuestions({
            ...(assignment || {}),
            id: assignmentId,
          });
          if (refreshedQuestions.length > 0) {
            setQuestions(refreshedQuestions);
          }
        } catch (refreshErr) {
          console.error("Error refreshing completed assignment questions:", refreshErr);
        }
      }

      try {
        sessionStorage.removeItem(`quizapp_expired_assignment_q_${assignmentId}`);
      } catch {
        // Ignore storage error
      }

      setAssignment(prev => ({
        ...prev,
        status: "completed",
        score: totalScore,
        correct_answers: correctAnswers,
        completed_at: completedAt,
        time_taken: totalTime
      }));

      setShowResults(true);
      void queryClient.invalidateQueries({ queryKey: ["pendingAssignments"] });
      void queryClient.invalidateQueries({ queryKey: ["studentDashboard"] });
      setAlertModal({
        isOpen: true,
        title: isSurvey
          ? t("student.surveyComplete", "Survey Complete!")
          : t("assignedQuiz.quizCompleted", "Quiz Completed!"),
        message: isSurvey
          ? t("student.thankYouForParticipation", "Thank you for your participation!")
          : t("assignedQuiz.scoreMessage", {
              score: totalScore,
              correct: correctAnswers,
              total: questions.length,
              defaultValue: "You scored {{score}} points with {{correct}}/{{total}} correct answers."
            }),
        type: "success"
      });
    } catch (err) {
      console.error("Error submitting quiz:", err);
      setAlertModal({
        isOpen: true,
        title: t("common.error", "Error"),
        message: err.message,
        type: "error"
      });
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    submitQuizRef.current = () => {
      handleSubmit(true);
    };
  });

  const formatTime = (ms) => {
    if (ms <= 0) return "0:00";
    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
    }
    return `${minutes}:${seconds.toString().padStart(2, "0")}`;
  };

  const isUrgent = deadlineRemaining !== null && deadlineRemaining < 30 * 60 * 1000; // < 30 minutes

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center">
        <Loader2 size={48} className="animate-spin text-orange-500" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-xl shadow-lg p-8 text-center max-w-md">
          <AlertTriangle size={48} className="mx-auto mb-4 text-red-500" />
          <h2 className="text-xl font-bold text-gray-800 mb-2">{t("common.error", "Error")}</h2>
          <p className="text-gray-600 mb-6">{error}</p>
          <button
            onClick={() => setView("assigned-quizzes")}
            className="bg-orange-600 hover:bg-orange-700 text-white px-6 py-3 rounded-lg font-semibold"
          >
            {t("common.back", "Back")}
          </button>
        </div>
      </div>
    );
  }

  const currentQuestion = questions[currentQuestionIndex];
  const currentAnswer = currentQuestion ? answers[currentQuestion.id] : null;
  const isSurvey = Boolean(quiz?.is_survey);
  const correctOpt = currentQuestion?.options?.find((o) => o.is_correct) || null;
  const answeredCount = Object.keys(answers).length;
  const progress = questions.length > 0 ? (answeredCount / questions.length) * 100 : 0;

  // Results View
  if (showResults) {
    const totalScore = assignment?.score ?? Object.values(answers).reduce((sum, a) => sum + (a.pointsEarned || 0), 0);
    const correctAnswers = assignment?.correct_answers ?? Object.values(answers).filter(a => a.isCorrect).length;
    const accuracyPercent = questions.length > 0 ? Math.round((correctAnswers / questions.length) * 100) : 0;
    const isSurvey = Boolean(quiz?.is_survey);

    return (
      <div className="min-h-screen bg-gradient-to-br from-orange-500 to-orange-600 p-4">
        <div className="max-w-3xl mx-auto">
          {/* Results Header */}
          <div className="bg-white rounded-2xl shadow-xl p-8 mb-6 text-center">
            <CheckCircle size={64} className="mx-auto mb-4 text-green-500" />
            <h1 className="text-3xl font-bold text-gray-800 mb-2">
              {t("assignedQuiz.quizCompleted", "Quiz Completed!")}
            </h1>
            <p className="text-gray-600 mb-6">{quiz?.title}</p>

            {!isSurvey && (
              <div className="grid grid-cols-3 gap-4 mb-6">
                <div className="bg-orange-50 rounded-xl p-4">
                  <p className="text-3xl font-bold text-orange-600">{totalScore}</p>
                  <p className="text-sm text-gray-600">{t("assignedQuiz.points", "Points")}</p>
                </div>
                <div className="bg-green-50 rounded-xl p-4">
                  <p className="text-3xl font-bold text-green-600">{correctAnswers}/{questions.length}</p>
                  <p className="text-sm text-gray-600">{t("assignedQuiz.correct", "Correct")}</p>
                </div>
                <div className="bg-blue-50 rounded-xl p-4">
                  <p className="text-3xl font-bold text-blue-600">{accuracyPercent}%</p>
                  <p className="text-sm text-gray-600">{t("assignedQuiz.accuracy", "Accuracy")}</p>
                </div>
              </div>
            )}

            <button
              onClick={() => setView("assigned-quizzes")}
              className="bg-orange-600 hover:bg-orange-700 text-white px-8 py-3 rounded-lg font-semibold"
            >
              {t("common.backToList", "Back to Assigned Quizzes")}
            </button>
          </div>

          {/* Question Review */}
          <div className="bg-white rounded-2xl shadow-xl p-6">
            <h2 className="text-xl font-bold text-gray-800 mb-4">
              {t("assignedQuiz.questionReview", "Question Review")}
            </h2>
            <div className="space-y-4">
              {questions.map((q, idx) => {
                const answer = answers[q.id];
                const selectedOpt = answer ? q.options?.[answer.optionIndex] : null;
                const correctOpt = q.options?.find(o => o.is_correct);
                const cardClass = isSurvey
                  ? "border-gray-200 bg-gray-50"
                  : answer?.isCorrect
                    ? "border-green-200 bg-green-50"
                    : "border-red-200 bg-red-50";
                const badgeClass = isSurvey
                  ? "bg-orange-500"
                  : answer?.isCorrect
                    ? "bg-green-500"
                    : "bg-red-500";
                return (
                  <div key={q.id} className={`p-4 rounded-lg border-2 ${cardClass}`}>
                    <div className="flex items-start gap-3">
                      <span className={`w-8 h-8 rounded-full flex items-center justify-center text-white font-bold ${badgeClass}`}>
                        {idx + 1}
                      </span>
                      <div className="flex-1">
                        <p className="font-medium text-gray-800">{q.question_text}</p>
                        {answer ? (
                          <div className="text-sm mt-2 space-y-1">
                            <p>
                              <span className="text-gray-600">{t("assignedQuiz.yourAnswer", "Your answer")}: </span>
                              <span className={isSurvey ? "text-gray-800 font-semibold" : answer.isCorrect ? "text-green-600 font-semibold" : "text-red-600"}>
                                {selectedOpt?.text || (selectedOpt?.image_url ? `[${t("common.image", "Image")}]` : "")}
                              </span>
                              {!isSurvey && !answer.isCorrect && (
                                <span className="text-green-600 ml-2">
                                  ({t("assignedQuiz.correctAnswer", "Correct")}: {correctOpt?.text || (correctOpt?.image_url ? `[${t("common.image", "Image")}]` : "")})
                                </span>
                              )}
                            </p>
                            {selectedOpt?.image_url && (
                              <img
                                src={selectedOpt.image_url}
                                alt={selectedOpt.text || t("assignedQuiz.yourAnswer", "Your answer")}
                                className="max-h-20 rounded object-contain mt-1"
                              />
                            )}
                          </div>
                        ) : (
                          <p className="text-sm mt-2 text-gray-500 italic">{t("assignedQuiz.notAnswered", "Not answered")}</p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <AlertModal
          isOpen={alertModal.isOpen}
          title={alertModal.title}
          message={alertModal.message}
          type={alertModal.type}
          onClose={() => setAlertModal((prev) => ({ ...prev, isOpen: false }))}
        />
      </div>
    );
  }

  // Quiz Taking View
  return (
    <div className="min-h-screen bg-gradient-to-br from-orange-500 to-orange-600 flex flex-col">
      {/* Header */}
      <header className="bg-white shadow-md p-4">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-gray-800">{quiz?.title}</h1>
            <p className="text-sm text-gray-500">
              {t("assignedQuiz.question", "Question")} {currentQuestionIndex + 1} / {questions.length}
            </p>
          </div>

          <div className="flex items-center gap-4">
            {/* Question Timer - Prominent */}
            {!answers[currentQuestion?.id] && timeLeft !== null && (
              <div className={`flex items-center gap-2 px-6 py-3 rounded-full font-black border-4 shadow-lg transform transition-all ${timeLeft <= 5
                ? "bg-red-100 border-red-500 text-red-600 scale-110 animate-pulse"
                : "bg-white border-blue-500 text-blue-600"
                }`}>
                <Clock size={32} strokeWidth={2.5} />
                <span className="text-3xl tabular-nums tracking-wider">{timeLeft}</span>
              </div>
            )}

            {/* Deadline Timer */}
            <div className={`flex items-center gap-2 px-4 py-2 rounded-lg ${isUrgent ? "bg-red-100 text-red-700" : "bg-orange-100 text-orange-700"}`}>
              {isUrgent ? <AlertTriangle size={20} /> : <Calendar size={20} />}
              <div>
                <span className="font-semibold">{formatTime(deadlineRemaining)}</span>
                <span className="text-xs ml-1 block">{t("assignedQuiz.remaining", "remaining")}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="max-w-4xl mx-auto mt-3">
          <div className="flex items-center gap-2 text-sm text-gray-600 mb-1">
            <span>{t("assignedQuiz.progress", "Progress")}: {answeredCount}/{questions.length}</span>
          </div>
          <div className="w-full bg-gray-200 rounded-full h-2">
            <div
              className="bg-orange-500 h-2 rounded-full transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </header>

      {/* Question Content */}
      <main className="flex-1 p-4">
        <div className="max-w-4xl mx-auto">
          {currentQuestion && (
            <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-xl p-6 sm:p-8">
              {/* Question Text */}
              <div className="mb-6">
                <h2 className="text-xl sm:text-2xl font-bold text-gray-800 text-center">
                  {currentQuestion.question_text}
                </h2>
                {currentQuestion.image_url && (
                  <div className="mt-4 flex justify-center">
                    <img
                      src={currentQuestion.image_url}
                      alt="Question"
                      className="max-h-48 sm:max-h-64 rounded-lg object-contain"
                    />
                  </div>
                )}
                {currentQuestion.video_url && (
                  <AutoPlayVideo
                    src={currentQuestion.video_url}
                    className="max-w-[min(100%,28rem)] mx-auto rounded-lg shadow-lg mt-4"
                    reloadKey={currentQuestion.id}
                  />
                )}
                {currentQuestion.gif_url && (
                  <div className="mt-4 flex justify-center">
                    <img
                      src={currentQuestion.gif_url}
                      alt="Question GIF"
                      className="max-h-48 sm:max-h-64 rounded-lg object-contain"
                    />
                  </div>
                )}
              </div>

              {/* Time's Up Message */}
              {timeLeft === 0 && !answers[currentQuestion.id] && (
                <div className="mb-6 bg-red-100 border border-red-300 text-red-700 p-4 rounded-lg text-center animate-bounce">
                  <p className="font-bold text-lg">{t("session.timeUp", "Time's Up!")}</p>
                  <p className="text-sm">{t("assignedQuiz.timeUpMessage", "You can no longer answer this question.")}</p>
                </div>
              )}

              {/* Answer Feedback Banner */}
              {currentAnswer && !isSurvey && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`mb-6 p-4 rounded-xl border-2 flex flex-col sm:flex-row items-center justify-center gap-3 text-center ${
                    currentAnswer.isCorrect
                      ? "bg-green-50 border-green-300 text-green-800"
                      : "bg-red-50 border-red-300 text-red-800"
                  }`}
                >
                  {currentAnswer.isCorrect ? (
                    <CheckCircle size={28} className="text-green-600 shrink-0" />
                  ) : (
                    <XCircle size={28} className="text-red-600 shrink-0" />
                  )}
                  <div>
                    <p className="font-bold text-lg">
                      {currentAnswer.isCorrect
                        ? t("session.correctAnswer", "Correct!")
                        : t("student.incorrect", "Incorrect")}
                    </p>
                    {correctOpt && (
                      <div className="text-sm mt-1 flex flex-wrap items-center justify-center gap-2">
                        <span>{t("student.theCorrectAnswerWas", "The correct answer was:")}</span>
                        {correctOpt.text && (
                          <span className="font-bold text-green-700">{correctOpt.text}</span>
                        )}
                        {correctOpt.image_url && (
                          <img
                            src={correctOpt.image_url}
                            alt={correctOpt.text || t("assignedQuiz.correctAnswer", "Correct")}
                            className="max-h-16 rounded object-contain inline-block border border-green-300"
                          />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Answer Options - Hidden during read time if not answering/answered */}
              {showOptions ? (
                <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 fade-in`} style={{ animation: 'fadeIn 0.5s ease-in' }}>
                  {currentQuestion.options?.map((opt, idx) => {
                    if (!opt.text && !opt.image_url) return null;

                    const style = answerStyles[idx % answerStyles.length];
                    const IconComponent = style.icon;
                    const isSelected = currentAnswer?.optionIndex === idx;
                    const isDisabled = (timeLeft === 0 && !isSelected) || (currentAnswer !== undefined);
                    const showFeedback = Boolean(currentAnswer && !isSurvey);
                    const isCorrectOption = Boolean(opt.is_correct);

                    let stateClasses = !isDisabled ? style.hover : "opacity-50 cursor-not-allowed";
                    let ringClasses = isSelected ? `ring-4 ${style.ring} scale-105` : "";

                    if (showFeedback) {
                      if (isCorrectOption) {
                        stateClasses = "opacity-100 cursor-not-allowed";
                        ringClasses = isSelected ? "ring-4 ring-green-400 scale-105" : "ring-4 ring-green-400";
                      } else if (isSelected) {
                        stateClasses = "opacity-90 cursor-not-allowed";
                        ringClasses = "ring-4 ring-red-400 scale-105";
                      } else {
                        stateClasses = "opacity-40 cursor-not-allowed";
                        ringClasses = "";
                      }
                    }

                    return (
                      <button
                        key={idx}
                        onClick={() => handleSelectOption(currentQuestion.id, idx)}
                        disabled={isDisabled}
                        className={`${style.bg} ${stateClasses} ${ringClasses} text-white ${opt.image_url ? "p-2" : "p-4 sm:p-6"} rounded-lg text-lg font-bold transition-all flex flex-col items-center justify-center relative`}
                      >
                        {!opt.image_url && <IconComponent size={24} fill="white" className="shrink-0" />}
                        {opt.image_url ? (
                          <>
                            <img
                              src={opt.image_url}
                              alt={opt.text || `Option ${idx + 1}`}
                              className="max-h-32 sm:max-h-48 w-full object-contain rounded"
                            />
                            {opt.text && <span className="text-center mt-1 text-base">{opt.text}</span>}
                          </>
                        ) : (
                          <span className="text-center">{opt.text}</span>
                        )}
                        {showFeedback ? (
                          isCorrectOption ? (
                            <CheckCircle size={24} className="absolute top-2 right-2 bg-white text-green-600 rounded-full p-0.5" />
                          ) : isSelected ? (
                            <XCircle size={24} className="absolute top-2 right-2 bg-white text-red-600 rounded-full p-0.5" />
                          ) : null
                        ) : (
                          isSelected && (
                            <CheckCircle size={24} className="absolute top-2 right-2 bg-white text-green-600 rounded-full p-0.5" />
                          )
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="h-48 flex items-center justify-center">
                  {/* Placeholder for reading time, keep layout stable or just empty */}
                  <div className="flex flex-col items-center text-gray-400 animate-pulse">
                    <Clock size={48} className="mb-2 opacity-50" />
                    <p className="text-sm font-medium tracking-widest uppercase">
                      {t("assignedQuiz.readingTime", "Reading Time")}
                    </p>
                  </div>
                </div>
              )}

              {/* Navigation */}
              <div className="mt-8 flex items-center justify-between">
                <button
                  onClick={() => goToQuestion(currentQuestionIndex - 1)}
                  disabled={currentQuestionIndex === 0}
                  className="flex items-center gap-2 px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <ChevronLeft size={20} />
                  {t("assignedQuiz.previous", "Previous")}
                </button>

                {currentQuestionIndex === questions.length - 1 ? (
                  <button
                    onClick={() => handleSubmit(false)}
                    disabled={submitting}
                    className="flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white px-6 py-3 rounded-lg font-semibold disabled:opacity-50"
                  >
                    {submitting ? (
                      <Loader2 size={20} className="animate-spin" />
                    ) : (
                      <Send size={20} />
                    )}
                    {t("assignedQuiz.submitQuiz", "Submit Quiz")}
                  </button>
                ) : (
                  <button
                    onClick={() => goToQuestion(currentQuestionIndex + 1)}
                    className="flex items-center gap-2 bg-orange-600 hover:bg-orange-700 text-white px-4 py-2 rounded-lg"
                  >
                    {t("assignedQuiz.next", "Next")}
                    <ChevronRight size={20} />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      <AlertModal
        isOpen={alertModal.isOpen}
        title={alertModal.title}
        message={alertModal.message}
        type={alertModal.type}
        onClose={() => setAlertModal((prev) => ({ ...prev, isOpen: false }))}
      />
      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}
