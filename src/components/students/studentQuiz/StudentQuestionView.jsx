import { useTranslation } from "react-i18next";
import { Clock, Heart, Spade, Diamond, Club } from "lucide-react";
import { buildAnswerShuffleMap } from "../../../utils/answerShuffle";
import { formatBombTime } from "../../../utils/defuseMode";
import { sanitizeHttpsUrl } from "../../../utils/sanitize";
import AutoPlayVideo from "../../common/AutoPlayVideo";
import BombDevice from "../../common/BombDevice";
import CrisisScreen from "../../common/CrisisScreen";
import {
  DEFAULT_THEME_PRIMARY,
  TRACK_RING_BG,
  TRACK_RING_WARNING,
} from "../../../theme/themeDefaults";

const ANSWER_STYLES = [
  { bg: "bg-red-500", hover: "hover:bg-red-600", ring: "ring-red-400", icon: Heart },
  { bg: "bg-blue-600", hover: "hover:bg-blue-700", ring: "ring-blue-400", icon: Spade },
  { bg: "bg-orange-500", hover: "hover:bg-orange-600", ring: "ring-orange-400", icon: Diamond },
  { bg: "bg-green-500", hover: "hover:bg-green-600", ring: "ring-green-400", icon: Club },
];

export default function StudentQuestionView({
  sessionId,
  session,
  quiz,
  theme,
  participant,
  currentQuestion,
  totalQuestions,
  backgroundStyle,
  isDefuseMode,
  bombTimeRemaining,
  bombTotalTime,
  timeRemaining,
  showAnswers,
  isThinkingTime,
  thinkingCountdown,
  answerRevealCountdown,
  hasAnswered,
  selectedOption,
  wasCorrect,
  pointsEarned,
  showCorrectAnswer,
  onSubmitAnswer,
}) {
  const { t } = useTranslation();

  if (session.status === "question_active" && !currentQuestion) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={backgroundStyle}>
        <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-12 text-center max-w-md">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-700 mx-auto mb-4"></div>
          <p className="text-gray-600">{t("student.getReadyQuizStarting")}</p>
        </div>
      </div>
    );
  }

  if (session.status === "question_active" && currentQuestion) {
    const displayOptions = session?.randomize_answers
      ? buildAnswerShuffleMap(currentQuestion.options, sessionId, currentQuestion.id).shuffledOptions
      : currentQuestion.options;

    const rawOverlayUrl = theme?.background_image_url || quiz?.background_image_url;
    const safeOverlayUrl = rawOverlayUrl
      ? sanitizeHttpsUrl(rawOverlayUrl, { allowRelative: true })
      : "";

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
                    <span className="text-3xl font-bold text-blue-700">{timeRemaining}s</span>
                  </>
                )}
              </div>
              {!quiz?.is_survey && (
                <div className="text-right">
                  <p className="text-sm text-gray-600">{t("session.yourScore")}</p>
                  <p className="text-2xl font-bold text-blue-700">{participant?.score || 0}</p>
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
                {t("quiz.question")} {session.current_question_index + 1} {t("student.of")}{" "}
                {totalQuestions}
              </p>
              <h2
                className={`font-bold mb-4 transition-all duration-300 text-white drop-shadow-lg ${
                  showAnswers ? "text-3xl" : "text-4xl"
                }`}
                style={{ textShadow: "2px 2px 6px rgba(0,0,0,0.7), 0 0 20px rgba(0,0,0,0.4)" }}
              >
                {currentQuestion.question_text}
              </h2>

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

            {showAnswers ? (
              <div className="relative rounded-xl overflow-hidden">
                {safeOverlayUrl && (
                  <div
                    className="absolute inset-0 opacity-15"
                    style={{
                      backgroundImage: `url("${safeOverlayUrl}")`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }}
                  />
                )}
                <div className="relative grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
                  {displayOptions?.map((opt, idx) => {
                    if (!opt.text && !opt.image_url) return null;

                    const style = ANSWER_STYLES[idx];
                    const IconComponent = style.icon;
                    const isTimeOut = isDefuseMode ? bombTimeRemaining === 0 : timeRemaining === 0;

                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => onSubmitAnswer(idx)}
                        disabled={hasAnswered || isTimeOut}
                        className={`${style.bg} ${
                          !hasAnswered && !isTimeOut ? style.hover : ""
                        } ${selectedOption === idx ? `ring-4 ${style.ring}` : ""} min-h-16 text-white ${
                          opt.image_url ? "p-2" : "p-3 sm:p-4 md:p-6 lg:p-8"
                        } rounded-lg text-sm sm:text-base md:text-xl lg:text-2xl font-bold transition-all disabled:opacity-60 disabled:cursor-not-allowed flex flex-col items-center justify-center relative focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/80`}
                      >
                        {!opt.image_url && (
                          <IconComponent size={28} className="shrink-0" fill="white" />
                        )}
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
                  <p
                    className={`text-lg font-semibold mb-4 ${
                      isThinkingTime ? "text-yellow-700" : "text-gray-700"
                    }`}
                  >
                    {isThinkingTime
                      ? `${t("teacher.thinking")}...`
                      : t("quiz.revealingAnswersIn")}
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
                        stroke={
                          isThinkingTime
                            ? TRACK_RING_WARNING
                            : theme?.primary_color || DEFAULT_THEME_PRIMARY
                        }
                        strokeWidth="8"
                        strokeLinecap="round"
                        strokeDasharray="283"
                        strokeDashoffset="283"
                        transform="rotate(-90 50 50)"
                        style={{
                          animation: `circleProgress ${isThinkingTime ? 5 : 4}s linear forwards`,
                        }}
                      />
                    </svg>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span
                        className={`text-4xl font-bold ${isThinkingTime ? "text-yellow-700" : ""}`}
                        style={
                          !isThinkingTime
                            ? { color: theme?.primary_color || DEFAULT_THEME_PRIMARY }
                            : undefined
                        }
                      >
                        {isThinkingTime ? thinkingCountdown : answerRevealCountdown}
                      </span>
                    </div>
                  </div>
                  <p className="text-sm text-gray-500 mt-4">{t("quiz.getReady")}</p>
                </div>
                <style>{`
                  @keyframes circleProgress {
                    from { stroke-dashoffset: 283; }
                    to { stroke-dashoffset: 0; }
                  }
                `}</style>
              </div>
            )}

            {hasAnswered &&
              (quiz?.is_survey ? (
                <div
                  aria-live="polite"
                  className="mt-6 p-4 rounded-xl text-center bg-blue-100 text-blue-800"
                >
                  <p className="text-2xl font-bold">
                    ✓ {t("student.answerSubmitted", "Answer Submitted")}
                  </p>
                  <p className="text-sm mt-2 opacity-75">
                    {t("student.waitingForOtherPlayers", "Waiting for other players...")}
                  </p>
                </div>
              ) : (
                <div
                  aria-live="polite"
                  className={`mt-6 p-4 rounded-xl text-center ${
                    wasCorrect ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
                  }`}
                >
                  <p className="text-2xl font-bold">
                    {wasCorrect ? `✓ ${t("session.correctAnswer")}` : `✗ ${t("student.incorrect")}`}
                  </p>
                  <p className="text-lg">
                    {wasCorrect
                      ? `+${pointsEarned || currentQuestion.points} ${t("quiz.points")}!`
                      : t("student.betterLuckNextTime")}
                  </p>
                  <p className="text-sm mt-2 opacity-75">Waiting for other players...</p>
                </div>
              ))}

            {!hasAnswered && timeRemaining === 0 && (
              <div
                aria-live="polite"
                className="mt-6 p-4 rounded-xl text-center bg-gray-100 text-gray-800"
              >
                <p className="text-2xl font-bold">{t("session.timeUp")}</p>
                <p className="text-lg">{t("student.waitingForResults")}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (session.status === "showing_results" && !currentQuestion) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={backgroundStyle}>
        <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-12 text-center max-w-md">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-700 mx-auto mb-4"></div>
          <p className="text-gray-600">{t("student.waitingForResults")}</p>
        </div>
      </div>
    );
  }

  if (quiz?.is_survey) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={backgroundStyle}>
        <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-12 text-center max-w-md">
          <div className="text-6xl mb-4">👍</div>
          <h2 className="text-4xl font-bold text-blue-600 mb-6">
            {t("student.answerRecorded", "Answer Recorded")}
          </h2>
          <p className="text-gray-600">
            {session.current_question_index >= totalQuestions - 1
              ? t("student.waitingForResults", "Waiting for teacher to show final results...")
              : t("student.waitingForNextQuestion", "Waiting for next question...")}
          </p>
        </div>
      </div>
    );
  }

  const correctOpt = currentQuestion?.options?.find((o) => o.is_correct);
  const isLastQuestion = session.current_question_index >= totalQuestions - 1;

  if (isDefuseMode) {
    return (
      <div
        className="min-h-screen py-8 px-4 flex items-center justify-center"
        style={backgroundStyle}
      >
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
                  <h2 className="text-3xl font-bold text-green-600 mb-1">
                    {t("session.correctAnswer")}
                  </h2>
                </>
              ) : (
                <>
                  <div className="text-5xl mb-2">😔</div>
                  <h2 className="text-3xl font-bold text-red-600 mb-1">
                    {t("student.incorrect")}
                  </h2>
                </>
              )}
            </div>

            {showCorrectAnswer && (
              <div className="mb-4">
                <p className="text-gray-600 mb-2">{t("student.theCorrectAnswerWas")}</p>
                {correctOpt?.image_url ? (
                  <img
                    src={correctOpt.image_url}
                    alt={correctOpt.text || "Correct answer"}
                    className="max-h-32 object-contain rounded mx-auto"
                  />
                ) : (
                  <p className="text-xl font-bold text-green-600">{correctOpt?.text}</p>
                )}
              </div>
            )}

            <div className="bg-blue-50 rounded-xl p-4 inline-block px-8">
              <p className="text-gray-600 text-sm mb-1">{t("session.yourScore")}</p>
              <p className="text-3xl font-bold text-blue-700">{participant?.score || 0}</p>
            </div>

            <p className="text-gray-600 mt-4">
              {isLastQuestion ? t("student.waitingForResults") : t("student.waitingForNextQuestion")}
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
              <h2 className="text-4xl font-bold text-green-600 mb-2">
                {t("session.correctAnswer")}
              </h2>
            </>
          ) : (
            <>
              <div className="text-6xl mb-4">😔</div>
              <h2 className="text-4xl font-bold text-red-600 mb-2">{t("student.incorrect")}</h2>
            </>
          )}
        </div>

        {showCorrectAnswer && (
          <div className="mb-6">
            <p className="text-gray-600 mb-2">{t("student.theCorrectAnswerWas")}</p>
            {correctOpt?.image_url ? (
              <img
                src={correctOpt.image_url}
                alt={correctOpt.text || "Correct answer"}
                className="max-h-32 object-contain rounded mx-auto"
              />
            ) : (
              <p className="text-xl font-bold text-green-600">{correctOpt?.text}</p>
            )}
          </div>
        )}

        <div className="bg-blue-50 rounded-xl p-6">
          <p className="text-gray-600 mb-1">{t("session.yourScore")}</p>
          <p className="text-4xl font-bold text-blue-700">{participant?.score || 0}</p>
        </div>

        <p className="text-gray-600 mt-6">
          {isLastQuestion ? t("student.waitingForResults") : t("student.waitingForNextQuestion")}
        </p>
      </div>
    </div>
  );
}
