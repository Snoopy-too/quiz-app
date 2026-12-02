import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, CheckCircle2, Shield, Swords, Target, Users } from "lucide-react";
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Select,
  Skeleton,
} from "../../ui";
import {
  fetchTeacherVocabBattleReport,
  type TeacherVocabBattleReport,
} from "../../../infrastructure/vocabBattleRepository";

export interface VocabBattleReportsPanelProps {
  teacherId: string | undefined;
}

export default function VocabBattleReportsPanel({ teacherId }: VocabBattleReportsPanelProps) {
  const { t } = useTranslation();
  const [report, setReport] = useState<TeacherVocabBattleReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedListFilter, setSelectedListFilter] = useState<string>("all");

  useEffect(() => {
    if (!teacherId) return;
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchTeacherVocabBattleReport(teacherId);
        if (!cancelled) setReport(data);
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
  }, [teacherId, t]);

  const listOptions = useMemo(() => {
    if (!report) return [];
    const seen = new Map<string, string>();
    for (const m of report.matches) {
      if (m.vocab_list_id && !seen.has(m.vocab_list_id)) {
        seen.set(m.vocab_list_id, m.vocab_list_title);
      }
    }
    return Array.from(seen.entries()).map(([id, title]) => ({ id, title }));
  }, [report]);

  const filteredTopMissed = useMemo(() => {
    if (!report) return [];
    if (selectedListFilter === "all") return report.topMissedWords;
    return report.topMissedWords.filter((w) => w.vocabListId === selectedListFilter);
  }, [report, selectedListFilter]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <Card key={idx}>
              <CardBody className="space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-8 w-16" />
              </CardBody>
            </Card>
          ))}
        </div>
        <Card>
          <CardBody>
            <Skeleton className="h-48 w-full" />
          </CardBody>
        </Card>
      </div>
    );
  }

  if (error) {
    return (
      <Card className="border-danger-600/40">
        <CardBody className="text-sm font-medium text-danger-600">{error}</CardBody>
      </Card>
    );
  }

  if (!report || report.matches.length === 0) {
    return (
      <EmptyState
        icon={<Swords className="h-6 w-6" aria-hidden="true" />}
        title={t("vocabBattle.reports.noMatchesTitle", "No completed Vocab Battles yet")}
        description={t(
          "vocabBattle.reports.noMatchesDesc",
          "Once students complete pair-work Battleship duels, class accuracy and most-missed words will appear here.",
        )}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardBody className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-ink-muted">
                {t("vocabBattle.reports.totalMatches", "Completed battles")}
              </p>
              <p className="mt-1 text-2xl font-bold text-ink">{report.summary.totalMatches}</p>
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
                {t("vocabBattle.reports.interceptRate", "Intercept rate")}
              </p>
              <p className="mt-1 text-2xl font-bold text-brand-700">
                {report.summary.avgInterceptRatePct}%
              </p>
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </span>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-ink-muted">
                {t("vocabBattle.reports.totalShots", "Torpedoes fired")}
              </p>
              <p className="mt-1 text-2xl font-bold text-ink">{report.summary.totalShotsFired}</p>
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Target className="h-5 w-5" aria-hidden="true" />
            </span>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-ink-muted">
                {t("vocabBattle.reports.totalMissed", "Words missed")}
              </p>
              <p className="mt-1 text-2xl font-bold text-danger-600">
                {report.summary.totalMissedWords}
              </p>
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-danger-600/10 text-danger-600">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </span>
          </CardBody>
        </Card>
      </div>

      {/* Top Missed Words */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-ink">
              {t("vocabBattle.reports.mostMissedTitle", "Most Missed Vocabulary Words")}
            </h3>
            <p className="text-xs text-ink-muted">
              {t(
                "vocabBattle.reports.mostMissedDesc",
                "Words students failed to intercept in time — ideal for class review.",
              )}
            </p>
          </div>
          {listOptions.length > 0 && (
            <div className="w-full sm:w-64">
              <Select
                value={selectedListFilter}
                onChange={(e) => setSelectedListFilter(e.target.value)}
                aria-label={t("vocabBattle.reports.filterByList", "Filter by vocab list")}
              >
                <option value="all">{t("vocabBattle.reports.allLists", "All vocab lists")}</option>
                {listOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.title}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </CardHeader>

        {filteredTopMissed.length === 0 ? (
          <CardBody className="flex items-center gap-2 text-sm text-success-600">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>{t("vocabBattle.reports.noMissedWords", "No missed words recorded.")}</span>
          </CardBody>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line bg-surface-muted/60 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                <tr>
                  <th className="px-5 py-3 text-left">
                    {t("vocabBattle.editor.japaneseCol", "Japanese")}
                  </th>
                  <th className="px-5 py-3 text-left">
                    {t("vocabBattle.editor.englishCol", "English")}
                  </th>
                  <th className="px-5 py-3 text-right">
                    {t("vocabBattle.reports.missesCol", "Misses")}
                  </th>
                  <th className="px-5 py-3 text-right">
                    {t("vocabBattle.reports.dudsCol", "Dud taps")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredTopMissed.slice(0, 20).map((row) => (
                  <tr key={row.key}>
                    <td className="px-5 py-3 font-semibold text-ink">{row.jaText}</td>
                    <td className="px-5 py-3 text-ink-muted">{row.enText}</td>
                    <td className="px-5 py-3 text-right">
                      <Badge variant="warning">{row.missCount}</Badge>
                    </td>
                    <td className="px-5 py-3 text-right text-ink-muted">{row.totalDudAttempts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Recent Battles & Student Participation */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex items-center gap-2">
            <Users className="h-4 w-4 text-brand-600" aria-hidden="true" />
            <h3 className="text-base font-semibold text-ink">
              {t("vocabBattle.reports.studentSummaryTitle", "Student Battle Performance")}
            </h3>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line bg-surface-muted/60 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                <tr>
                  <th className="px-4 py-2.5 text-left">{t("auth.student", "Student")}</th>
                  <th className="px-4 py-2.5 text-right">
                    {t("vocabBattle.reports.matchesCol", "Matches")}
                  </th>
                  <th className="px-4 py-2.5 text-right">
                    {t("vocabBattle.reports.winsCol", "Wins")}
                  </th>
                  <th className="px-4 py-2.5 text-right">
                    {t("vocabBattle.reports.interceptsCol", "Intercepts")}
                  </th>
                  <th className="px-4 py-2.5 text-right">
                    {t("vocabBattle.reports.dudsCol", "Dud taps")}
                  </th>
                  <th className="px-4 py-2.5 text-right">
                    {t("vocabBattle.reports.missesCol", "Misses")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {report.studentStats.map((st) => (
                  <tr key={st.studentId}>
                    <td className="px-4 py-2.5 font-medium text-ink">{st.studentName}</td>
                    <td className="px-4 py-2.5 text-right text-ink-muted">{st.matchesPlayed}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-brand-700">
                      {st.wins}
                    </td>
                    <td className="px-4 py-2.5 text-right text-ink-muted">{st.intercepts}</td>
                    <td className="px-4 py-2.5 text-right text-warning-500">{st.duds}</td>
                    <td className="px-4 py-2.5 text-right text-danger-600">{st.missedCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-base font-semibold text-ink">
              {t("vocabBattle.reports.recentMatchesTitle", "Recent Matches")}
            </h3>
          </CardHeader>
          <div className="max-h-80 divide-y divide-line overflow-y-auto">
            {report.matches.slice(0, 20).map((m) => {
              const isDraw = m.winner_id === null;
              const winnerName =
                m.winner_id === m.host_id
                  ? m.host_name
                  : m.winner_id === m.guest_id
                    ? (m.guest_name ?? "Guest")
                    : t("vocabBattle.reports.drawBadge", "Draw");
              return (
                <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">
                      {m.host_name} vs {m.guest_name ?? "Partner"}
                    </p>
                    <p className="truncate text-xs text-ink-muted">
                      {m.vocab_list_title} ·{" "}
                      {m.completed_at ? new Date(m.completed_at).toLocaleDateString() : ""}
                    </p>
                  </div>
                  <Badge variant={isDraw ? "neutral" : "success"} className="shrink-0">
                    {winnerName}
                  </Badge>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
