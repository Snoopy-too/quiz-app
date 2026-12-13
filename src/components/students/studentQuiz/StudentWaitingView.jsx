import { useTranslation } from "react-i18next";
import { Users, ArrowLeft } from "lucide-react";
import { DEFAULT_THEME_PRIMARY } from "../../../theme/themeDefaults";

export default function StudentWaitingView({
  session,
  quiz,
  theme,
  participant,
  currentUserName,
  backgroundStyle,
  showCountdown,
  countdown,
  teamInfo,
  leavingTeam,
  onLeaveTeam,
  onBackToDashboard,
}) {
  const { t } = useTranslation();

  if (showCountdown) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={backgroundStyle}>
        <div className="text-center">
          <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-12 max-w-md">
            <h1 className="text-4xl font-bold text-gray-800 mb-8">{quiz?.title}</h1>
            <div className="mb-4">
              <p className="text-gray-600 mb-4">{t("student.startingIn")}</p>
              <div
                className="text-6xl md:text-8xl font-bold animate-pulse"
                style={{ color: theme?.primary_color || DEFAULT_THEME_PRIMARY }}
              >
                {countdown}
              </div>
            </div>
            <p className="text-sm text-gray-500 mt-6">{t("student.getReadyQuizStarting")}</p>
          </div>
        </div>
      </div>
    );
  }

  if (session?.status === "waiting") {
    const isTeam = session.mode === "team" && participant?.team_id;

    return (
      <div className="min-h-screen flex items-center justify-center p-4" style={backgroundStyle}>
        <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-8 sm:p-10 text-center max-w-md w-full">
          <div className="animate-pulse text-5xl mb-3">⏳</div>
          <h2 className="text-3xl font-bold mb-2">{t("student.youreIn")}</h2>
          <p className="text-gray-600 mb-3 text-sm">{t("student.waitingForTeacherToStart")}</p>
          <p
            className="text-base font-semibold mb-6"
            style={{ color: theme?.primary_color || DEFAULT_THEME_PRIMARY }}
          >
            {quiz?.title}
          </p>

          {isTeam && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-6 text-left">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs uppercase tracking-wider text-blue-600 font-bold">
                  {t("student.yourTeam", "Your Team")}
                </span>
                {teamInfo?.team_code && !teamInfo.is_shared_device && (
                  <span className="text-xs font-mono font-bold bg-white text-blue-700 px-2 py-0.5 rounded border border-blue-200">
                    {t("student.teamCode")}: {teamInfo.team_code}
                  </span>
                )}
              </div>

              <div className="text-xl font-bold text-blue-900 mb-3">
                {teamInfo?.name || t("student.team")}
              </div>

              <div className="border-t border-blue-200 pt-2.5">
                <div className="flex items-center justify-between text-xs font-semibold text-blue-800 mb-1.5">
                  <span className="flex items-center gap-1">
                    <Users size={14} />
                    {t("student.teammates", "Teammates")} ({teamInfo?.members?.length || 1})
                  </span>
                  {teamInfo?.members?.length === 1 && (
                    <span className="text-amber-600 font-normal">
                      {t("student.waitingForTeammates", "Waiting for partner...")}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                  {(teamInfo?.members || [currentUserName || "You"]).map((name, idx) => (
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

          {isTeam && (
            <button
              onClick={onLeaveTeam}
              disabled={leavingTeam}
              className="w-full bg-gray-100 hover:bg-red-50 text-gray-700 hover:text-red-700 border border-gray-300 hover:border-red-300 px-4 py-2.5 rounded-xl font-medium text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <ArrowLeft size={16} />
              {leavingTeam
                ? t("student.leavingTeam", "Leaving team...")
                : t("student.leaveTeam", "Leave / Switch Team")}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center" style={backgroundStyle}>
      <div className="bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl p-12 text-center max-w-md">
        <div className="animate-pulse text-6xl mb-4">⏳</div>
        <h2 className="text-xl font-bold mb-4">{t("student.waitingForTeacherToStart")}</h2>
        {session?.status === "active" && (
          <p className="text-gray-600 mb-4">{t("student.getReadyQuizStarting")}</p>
        )}
        <p className="text-sm text-gray-500">Status: {session?.status}</p>

        <div className="mt-6">
          <button
            onClick={onBackToDashboard}
            className="text-blue-600 hover:text-blue-800 underline"
          >
            {t("student.backToDashboard")}
          </button>
        </div>
      </div>
    </div>
  );
}
