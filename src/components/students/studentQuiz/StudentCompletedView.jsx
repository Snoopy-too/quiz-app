import { useTranslation } from "react-i18next";
import { Trophy } from "lucide-react";
import ExplosionAnimation from "../../common/ExplosionAnimation";

export default function StudentCompletedView({
  session,
  quiz,
  participant,
  totalQuestions,
  correctAnswers,
  isDefuseMode,
  exploded,
  showExplosionAnim,
  onDismissExplosionAnim,
  backgroundStyle,
  onBackToDashboard,
}) {
  const { t } = useTranslation();

  if (session.status === "cancelled") {
    return (
      <div className="min-h-screen flex items-center justify-center" style={backgroundStyle}>
        <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-12 text-center max-w-md">
          <div className="text-6xl mb-6">🚫</div>
          <h2 className="text-3xl font-bold mb-4">{t("session.quizCancelled")}</h2>
          <p className="text-gray-600 mb-8">{t("session.quizCancelledByTeacher")}</p>
          <button
            onClick={onBackToDashboard}
            className="bg-blue-700 text-white px-8 py-3 rounded-lg hover:bg-blue-800 text-xl font-semibold"
          >
            {t("student.backToDashboard")}
          </button>
        </div>
      </div>
    );
  }

  if (quiz?.is_survey) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={backgroundStyle}>
        <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-12 text-center max-w-md">
          <div className="text-6xl mb-6">📊</div>
          <h2 className="text-4xl font-bold mb-6">
            {t("student.surveyComplete", "Survey Complete!")}
          </h2>
          <p className="text-gray-600 mb-8">
            {t("student.thankYouForParticipation", "Thank you for your participation!")}
          </p>
          <button
            onClick={onBackToDashboard}
            className="bg-blue-700 text-white px-8 py-3 rounded-lg hover:bg-blue-800 text-xl font-semibold w-full"
          >
            {t("student.backToDashboard")}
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
          <ExplosionAnimation onAnimationComplete={onDismissExplosionAnim} />
        )}
        <div
          className={`bg-neutral-900/95 border-4 ${
            isExploded
              ? "border-red-600 shadow-red-950/70"
              : "border-emerald-500 shadow-emerald-950/50"
          } text-white backdrop-blur-sm rounded-2xl shadow-2xl p-8 sm:p-12 text-center max-w-md w-full`}
        >
          <div className="text-6xl mb-4">{isExploded ? "💥" : "🎉"}</div>
          <h2
            className={`text-3xl sm:text-4xl font-black mb-2 ${
              isExploded ? "text-red-500" : "text-emerald-400"
            }`}
          >
            {isExploded ? "BOMB DETONATED!" : "BOMB DEFUSED!"}
          </h2>
          <p className="text-neutral-300 mb-6 font-medium text-sm sm:text-base">
            {isExploded
              ? "The countdown reached zero before defusal was complete."
              : "Mission accomplished! The quiz was completed before detonation."}
          </p>

          <div className="bg-neutral-950 rounded-xl p-6 mb-4 border border-neutral-800">
            <p className="text-neutral-400 text-sm mb-1">{t("student.finalScore")}</p>
            <p
              className={`text-5xl font-black font-mono ${
                isExploded ? "text-red-400" : "text-emerald-400"
              }`}
            >
              {participant?.score || 0}
            </p>
            <p className="text-neutral-400 mt-1 text-sm">{t("quiz.points")}</p>
          </div>

          {correctAnswers !== null && (
            <div className="bg-neutral-950 rounded-xl p-4 mb-6 border border-neutral-800">
              <p className="text-2xl font-bold text-amber-400 font-mono">
                {correctAnswers} / {totalQuestions}
              </p>
              <p className="text-neutral-400 text-sm mt-0.5">{t("student.questionsCorrect")}</p>
            </div>
          )}

          <button
            onClick={onBackToDashboard}
            className={`${
              isExploded ? "bg-red-600 hover:bg-red-700" : "bg-emerald-600 hover:bg-emerald-700"
            } text-white px-8 py-3 rounded-xl text-lg font-bold w-full transition shadow-lg`}
          >
            {t("student.backToDashboard")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center" style={backgroundStyle}>
      <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-12 text-center max-w-md">
        <Trophy className="mx-auto mb-6 text-yellow-500" size={80} />
        <h2 className="text-4xl font-bold mb-6">{t("student.quizComplete")}</h2>

        <div className="bg-blue-50 rounded-xl p-8 mb-6">
          <p className="text-gray-600 mb-2">{t("student.finalScore")}</p>
          <p className="text-5xl font-bold text-blue-700">{participant?.score || 0}</p>
          <p className="text-gray-600 mt-2">{t("quiz.points")}</p>
        </div>

        {correctAnswers !== null && (
          <div className="bg-green-50 rounded-xl p-6 mb-6">
            <p className="text-2xl font-bold text-green-700">
              {correctAnswers} / {totalQuestions}
            </p>
            <p className="text-gray-600 mt-1">{t("student.questionsCorrect")}</p>
          </div>
        )}

        <p className="text-gray-600 mb-6">{t("student.greatJob")}</p>

        <button
          onClick={onBackToDashboard}
          className="bg-blue-700 text-white px-8 py-3 rounded-lg hover:bg-blue-800 text-xl font-semibold"
        >
          {t("student.backToDashboard")}
        </button>
      </div>
    </div>
  );
}
