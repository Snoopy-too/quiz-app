import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import useStudentQuizSession from "../../hooks/useStudentQuizSession";
import { resolveBackgroundConfig } from "../../utils/themeBackground";
import {
  DEFAULT_THEME_PRIMARY,
  DEFAULT_THEME_SECONDARY,
  DEFAULT_THEME_TEXT_COLOR,
} from "../../theme/themeDefaults";
import AlertModal from "../common/AlertModal";
import ConfirmModal from "../common/ConfirmModal";
import ExplosionAnimation from "../common/ExplosionAnimation";
import StudentWaitingView from "./studentQuiz/StudentWaitingView";
import StudentQuestionView from "./studentQuiz/StudentQuestionView";
import StudentCompletedView from "./studentQuiz/StudentCompletedView";

export default function StudentQuiz({ sessionId, appState, setView }) {
  const { t } = useTranslation();
  const state = useStudentQuizSession({
    sessionId,
    currentUser: appState.currentUser,
    setView,
  });

  const {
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
  } = state;

  const quizBackgroundImageUrl = quiz?.background_image_url;
  const effectiveTheme = useMemo(
    () =>
      theme ||
      (quizBackgroundImageUrl ? { background_image_url: quizBackgroundImageUrl } : null),
    [theme, quizBackgroundImageUrl],
  );

  const { style: backgroundStyle } = useMemo(
    () => resolveBackgroundConfig(effectiveTheme, DEFAULT_THEME_PRIMARY, DEFAULT_THEME_SECONDARY),
    [effectiveTheme],
  );

  const textColor = theme?.text_color || DEFAULT_THEME_TEXT_COLOR;

  const renderContent = () => {
    if (loading) {
      return (
        <div className="min-h-screen flex items-center justify-center" style={backgroundStyle}>
          <p className="text-2xl" style={{ color: textColor }}>
            {t("student.joiningQuiz")}
          </p>
        </div>
      );
    }

    if (error) {
      return (
        <div className="min-h-screen bg-gray-50 flex items-center justify-center">
          <div className="text-center">
            <p className="text-xl text-red-600 mb-4">
              {t("common.error")}: {error}
            </p>
            <button
              onClick={handleBackToDashboard}
              className="bg-blue-700 text-white px-6 py-3 rounded-lg hover:bg-blue-800"
            >
              {t("student.backToDashboard")}
            </button>
          </div>
        </div>
      );
    }

    if (session?.status === "cancelled" || session?.status === "completed") {
      return (
        <StudentCompletedView
          session={session}
          quiz={quiz}
          participant={participant}
          totalQuestions={questions.length}
          correctAnswers={correctAnswers}
          isDefuseMode={isDefuseMode}
          exploded={exploded}
          showExplosionAnim={showExplosionAnim}
          onDismissExplosionAnim={dismissExplosionAnim}
          backgroundStyle={backgroundStyle}
          onBackToDashboard={handleBackToDashboard}
        />
      );
    }

    if (
      !showCountdown &&
      (session?.status === "question_active" || session?.status === "showing_results")
    ) {
      return (
        <StudentQuestionView
          sessionId={sessionId}
          session={session}
          quiz={quiz}
          theme={theme}
          participant={participant}
          currentQuestion={currentQuestion}
          totalQuestions={questions.length}
          backgroundStyle={backgroundStyle}
          isDefuseMode={isDefuseMode}
          bombTimeRemaining={bombTimeRemaining}
          bombTotalTime={bombTotalTime}
          timeRemaining={timeRemaining}
          showAnswers={showAnswers}
          isThinkingTime={isThinkingTime}
          thinkingCountdown={thinkingCountdown}
          answerRevealCountdown={answerRevealCountdown}
          hasAnswered={hasAnswered}
          selectedOption={selectedOption}
          wasCorrect={wasCorrect}
          pointsEarned={pointsEarned}
          showCorrectAnswer={showCorrectAnswer}
          onSubmitAnswer={submitAnswer}
        />
      );
    }

    return (
      <StudentWaitingView
        session={session}
        quiz={quiz}
        theme={theme}
        participant={participant}
        currentUserName={appState.currentUser?.name}
        backgroundStyle={backgroundStyle}
        showCountdown={showCountdown}
        countdown={countdown}
        teamInfo={teamInfo}
        leavingTeam={leavingTeam}
        onLeaveTeam={handleLeaveWaitingTeam}
        onBackToDashboard={handleBackToDashboard}
      />
    );
  };

  return (
    <>
      {renderContent()}
      {showExplosionAnim && (
        <ExplosionAnimation onAnimationComplete={dismissExplosionAnim} />
      )}
      <AlertModal
        isOpen={alertModal.isOpen}
        title={alertModal.title}
        message={alertModal.message}
        type={alertModal.type}
        onClose={closeAlertModal}
      />
      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        onConfirm={confirmModal.onConfirm}
        onCancel={closeConfirmModal}
        confirmStyle="danger"
      />
    </>
  );
}
