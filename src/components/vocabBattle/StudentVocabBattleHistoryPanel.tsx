import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Shield,
  Swords,
  Trophy,
  XCircle,
} from "lucide-react";
import { Badge, Card, CardBody, CardHeader, EmptyState, Skeleton } from "../ui";
import {
  fetchStudentVocabBattleHistory,
  type StudentVocabBattleHistory,
} from "../../infrastructure/vocabBattleRepository";

export interface StudentVocabBattleHistoryPanelProps {
  studentId: string | undefined;
}

export default function StudentVocabBattleHistoryPanel({
  studentId,
}: StudentVocabBattleHistoryPanelProps) {
  const { t } = useTranslation();
  const [history, setHistory] = useState<StudentVocabBattleHistory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedMatchId, setExpandedMatchId] = useState<string | null>(null);

  useEffect(() => {
    if (!studentId) return;
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchStudentVocabBattleHistory(studentId);
        if (!cancelled) setHistory(data);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : t("errors.somethingWentWrong"));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [studentId, t]);

  if (loading) {
    return (
      <Card>
        <CardBody className="space-y-3">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-24 w-full" />
        </CardBody>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="border-danger-600/40">
        <CardBody className="text-sm font-medium text-danger-600">{error}</CardBody>
      </Card>
    );
  }

  if (!history || history.matches.length === 0) {
    return (
      <EmptyState
        icon={<Swords className="h-6 w-6" aria-hidden="true" />}
        title={t("vocabBattle.results.noHistoryTitle", "No Vocab Battles completed yet")}
        description={t(
          "vocabBattle.results.noHistoryDesc",
          "Play a pair-work Battleship duel with a classmate to see your match history and missed words here.",
        )}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Stats Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardBody className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-ink-muted">
                {t("vocabBattle.results.battlesPlayed", "Battles played")}
              </p>
              <p className="mt-1 text-2xl font-bold text-ink">{history.summary.totalMatches}</p>
              {history.summary.draws > 0 && (
                <p className="mt-0.5 text-xs text-ink-muted">
                  {history.summary.draws} {t("vocabBattle.reports.drawsCol", "Draws")}
                </p>
              )}
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Swords className="h-5 w-5" aria-hidden="true" />
            </span>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-ink-muted">
                {t("vocabBattle.reports.winsCol", "Wins")}
              </p>
              <p className="mt-1 text-2xl font-bold text-success-600">{history.summary.wins}</p>
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-success-600">
              <Trophy className="h-5 w-5" aria-hidden="true" />
            </span>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-ink-muted">
                {t("vocabBattle.reports.lossesCol", "Losses")}
              </p>
              <p className="mt-1 text-2xl font-bold text-danger-600">{history.summary.losses}</p>
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-danger-600/10 text-danger-600">
              <XCircle className="h-5 w-5" aria-hidden="true" />
            </span>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-ink-muted">
                {t("vocabBattle.reports.interceptsCol", "Intercepts")}
              </p>
              <p className="mt-1 text-2xl font-bold text-brand-700">
                {history.summary.intercepts}
              </p>
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </span>
          </CardBody>
        </Card>
      </div>

      {/* Match History with Expandable Missed Words */}
      <Card>
        <CardHeader>
          <h3 className="text-base font-semibold text-ink">
            {t("vocabBattle.results.matchHistoryTitle", "Vocab Battle History")}
          </h3>
        </CardHeader>
        <div className="divide-y divide-line">
          {history.matches.map((match) => {
            const isHost = match.host_id === studentId;
            const opponentName = isHost ? (match.guest_name ?? "Partner") : match.host_name;
            const myHp = isHost ? (match.host_hp_remaining ?? 0) : (match.guest_hp_remaining ?? 0);
            const myIntercepts = isHost ? match.host_intercepts : match.guest_intercepts;
            const myDuds = isHost ? match.host_duds : match.guest_duds;
            const isDraw = match.winner_id === null;
            const didWin = match.winner_id === studentId;
            const missed = (history.missedRowsByMatchId[match.id] ?? []).filter(
              (r) => r.defender_id === studentId,
            );
            const expanded = expandedMatchId === match.id;

            return (
              <div key={match.id} className="px-4 py-3.5 sm:px-5">
                <button
                  type="button"
                  onClick={() => setExpandedMatchId(expanded ? null : match.id)}
                  className="flex w-full items-center justify-between gap-3 text-left"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={didWin ? "success" : isDraw ? "brand" : "neutral"}>
                        {didWin
                          ? t("vocabBattle.results.wonBadge", "Win")
                          : isDraw
                            ? t("vocabBattle.results.drawBadge", "Draw")
                            : t("vocabBattle.results.lostBadge", "Loss")}
                      </Badge>
                      <span className="truncate font-semibold text-ink">
                        vs {opponentName}
                      </span>
                    </div>
                    <p className="truncate text-xs text-ink-muted">
                      {match.vocab_list_title} · HP: {myHp}/{match.settings_snapshot.shipHealth} ·{" "}
                      {t("vocabBattle.summary.duds", "Duds")}: {myDuds} ·{" "}
                      {t("vocabBattle.reports.interceptsCol", "Intercepts")}: {myIntercepts} ·{" "}
                      {match.completed_at
                        ? new Date(match.completed_at).toLocaleDateString()
                        : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {missed.length > 0 ? (
                      <Badge variant="warning">
                        {t("vocabBattle.results.missedCountBadge", {
                          count: missed.length,
                          defaultValue: "{{count}} missed",
                        })}
                      </Badge>
                    ) : (
                      <Badge variant="success">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        {t("vocabBattle.results.perfectDefense", "0 missed")}
                      </Badge>
                    )}
                    {expanded ? (
                      <ChevronUp className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    )}
                  </div>
                </button>

                {expanded && (
                  <div className="mt-3 rounded-xl border border-line bg-surface-muted/50 p-3">
                    {missed.length === 0 ? (
                      <p className="text-xs font-medium text-success-600">
                        {t(
                          "vocabBattle.summary.noMissed",
                          "Clean defense — you didn't miss any words!",
                        )}
                      </p>
                    ) : (
                      <div className="divide-y divide-line">
                        {missed.map((row) => (
                          <div
                            key={row.id}
                            className="flex items-center justify-between gap-3 py-1.5 text-sm"
                          >
                            <span className="font-semibold text-ink">{row.ja_text}</span>
                            <span className="text-brand-700 font-medium">{row.en_text}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
