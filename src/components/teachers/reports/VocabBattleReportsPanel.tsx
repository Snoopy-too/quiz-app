import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Scale,
  Shield,
  Swords,
  Target,
  Users,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Select,
  Skeleton,
} from "../../ui";
import {
  buildVocabBattleReportView,
  extractVocabListOptions,
  sortStudentBattleStats,
  sortTopMissedWords,
} from "../../../domain/vocabBattle/analytics";
import {
  fetchTeacherVocabBattleReport,
  type TeacherVocabBattleReport,
} from "../../../infrastructure/vocabBattleRepository";
import type {
  MissedWordSortKey,
  SortDirection,
  StudentBattleSortKey,
} from "../../../schemas/vocabBattle";
import MatchmakingDialog from "./MatchmakingDialog";

export interface VocabBattleReportsPanelProps {
  teacherId: string | undefined;
}

const STUDENT_TEXT_SORT_KEYS = new Set<StudentBattleSortKey>(["studentName"]);
const MISSED_TEXT_SORT_KEYS = new Set<MissedWordSortKey>(["jaText", "enText"]);

interface SortableHeaderProps<K extends string> {
  label: string;
  sortKey: K;
  activeKey: K;
  direction: SortDirection;
  align?: "left" | "right";
  onSort: (key: K) => void;
}

function SortableHeader<K extends string>({
  label,
  sortKey,
  activeKey,
  direction,
  align = "right",
  onSort,
}: SortableHeaderProps<K>) {
  const isActive = activeKey === sortKey;
  const ariaSort = isActive ? (direction === "asc" ? "ascending" : "descending") : "none";

  return (
    <th
      className={align === "left" ? "px-4 py-3 text-left" : "px-4 py-3 text-right"}
      aria-sort={ariaSort}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`inline-flex items-center gap-1 font-semibold uppercase tracking-wider transition-colors hover:text-ink ${
          isActive ? "text-ink" : "text-ink-muted"
        }`}
      >
        <span>{label}</span>
        {isActive ? (
          direction === "asc" ? (
            <ChevronUp className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 opacity-50" aria-hidden="true" />
        )}
      </button>
    </th>
  );
}

export default function VocabBattleReportsPanel({ teacherId }: VocabBattleReportsPanelProps) {
  const { t } = useTranslation();
  const [report, setReport] = useState<TeacherVocabBattleReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedListFilter, setSelectedListFilter] = useState<string>("all");
  const [studentSort, setStudentSort] = useState<{
    key: StudentBattleSortKey;
    direction: SortDirection;
  }>({ key: "wins", direction: "desc" });
  const [missedSort, setMissedSort] = useState<{
    key: MissedWordSortKey;
    direction: SortDirection;
  }>({ key: "missCount", direction: "desc" });
  const [showAllMissed, setShowAllMissed] = useState(false);
  const [matchmakingOpen, setMatchmakingOpen] = useState(false);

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

  const listOptions = useMemo(
    () => extractVocabListOptions(report?.matches ?? []),
    [report],
  );

  const reportView = useMemo(() => {
    if (!report) return null;
    return buildVocabBattleReportView(report.matches, report.missedWords, selectedListFilter);
  }, [report, selectedListFilter]);

  const sortedStudentStats = useMemo(
    () =>
      sortStudentBattleStats(
        reportView?.studentStats ?? [],
        studentSort.key,
        studentSort.direction,
      ),
    [reportView, studentSort],
  );

  const sortedTopMissed = useMemo(
    () =>
      sortTopMissedWords(
        reportView?.topMissedWords ?? [],
        missedSort.key,
        missedSort.direction,
      ),
    [reportView, missedSort],
  );

  const hasAnyDraws = useMemo(
    () => sortedStudentStats.some((st) => st.draws > 0),
    [sortedStudentStats],
  );

  const activeListOption = useMemo(
    () => listOptions.find((opt) => opt.key === selectedListFilter) ?? null,
    [listOptions, selectedListFilter],
  );

  const handleStudentSort = (key: StudentBattleSortKey) => {
    setStudentSort((prev) => {
      if (prev.key === key) {
        return { key, direction: prev.direction === "asc" ? "desc" : "asc" };
      }
      return { key, direction: STUDENT_TEXT_SORT_KEYS.has(key) ? "asc" : "desc" };
    });
  };

  const handleMissedSort = (key: MissedWordSortKey) => {
    setMissedSort((prev) => {
      if (prev.key === key) {
        return { key, direction: prev.direction === "asc" ? "desc" : "asc" };
      }
      return { key, direction: MISSED_TEXT_SORT_KEYS.has(key) ? "asc" : "desc" };
    });
  };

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

  if (!report || !reportView || report.matches.length === 0) {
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

  const displayedMissedWords = showAllMissed ? sortedTopMissed : sortedTopMissed.slice(0, 20);

  return (
    <div className="space-y-6">
      {/* Scope & Matchmaking Action Bar */}
      <Card>
        <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {t("vocabBattle.reports.listScopeHint", "Showing results for")}
            </span>
            <div className="w-full sm:w-72">
              <Select
                value={selectedListFilter}
                onChange={(e) => {
                  setSelectedListFilter(e.target.value);
                  setShowAllMissed(false);
                }}
                aria-label={t("vocabBattle.reports.filterByList", "Filter by vocab list")}
              >
                <option value="all">{t("vocabBattle.reports.allLists", "All vocab lists")}</option>
                {listOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.title} ({opt.matchCount})
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <Button
            variant="primary"
            onClick={() => setMatchmakingOpen(true)}
            disabled={report.matches.length === 0}
          >
            <Scale className="h-4 w-4" aria-hidden="true" />
            {t("vocabBattle.reports.recommendMatchups", "Recommend Matchups")}
          </Button>
        </CardBody>
      </Card>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardBody className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-ink-muted">
                {t("vocabBattle.reports.totalMatches", "Completed battles")}
              </p>
              <p className="mt-1 text-2xl font-bold text-ink">{reportView.summary.totalMatches}</p>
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
                {reportView.summary.avgInterceptRatePct}%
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
              <p className="mt-1 text-2xl font-bold text-ink">
                {reportView.summary.totalShotsFired}
              </p>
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
                {reportView.summary.totalMissedWords}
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
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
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
          {activeListOption && <Badge variant="brand">{activeListOption.title}</Badge>}
        </CardHeader>

        {sortedTopMissed.length === 0 ? (
          <CardBody className="flex items-center gap-2 text-sm text-success-600">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>{t("vocabBattle.reports.noMissedWords", "No missed words recorded.")}</span>
          </CardBody>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-line bg-surface-muted/60 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  <tr>
                    <SortableHeader
                      label={t("vocabBattle.editor.japaneseCol", "Japanese")}
                      sortKey="jaText"
                      activeKey={missedSort.key}
                      direction={missedSort.direction}
                      align="left"
                      onSort={handleMissedSort}
                    />
                    <SortableHeader
                      label={t("vocabBattle.editor.englishCol", "English")}
                      sortKey="enText"
                      activeKey={missedSort.key}
                      direction={missedSort.direction}
                      align="left"
                      onSort={handleMissedSort}
                    />
                    <SortableHeader
                      label={t("vocabBattle.reports.missesCol", "Misses")}
                      sortKey="missCount"
                      activeKey={missedSort.key}
                      direction={missedSort.direction}
                      onSort={handleMissedSort}
                    />
                    <SortableHeader
                      label={t("vocabBattle.reports.dudsCol", "Dud taps")}
                      sortKey="totalDudAttempts"
                      activeKey={missedSort.key}
                      direction={missedSort.direction}
                      onSort={handleMissedSort}
                    />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {displayedMissedWords.map((row) => (
                    <tr key={row.key}>
                      <td className="px-4 py-3 font-semibold text-ink">{row.jaText}</td>
                      <td className="px-4 py-3 text-ink-muted">{row.enText}</td>
                      <td className="px-4 py-3 text-right">
                        <Badge variant="warning">{row.missCount}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right text-ink-muted">
                        {row.totalDudAttempts}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {sortedTopMissed.length > 20 && (
              <div className="border-t border-line px-4 py-2.5 text-center">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowAllMissed((prev) => !prev)}
                >
                  {showAllMissed
                    ? t("vocabBattle.reports.showTopMissed", "Show top 20")
                    : t("vocabBattle.reports.showAllMissed", {
                        count: sortedTopMissed.length,
                        defaultValue: "Show all ({{count}})",
                      })}
                </Button>
              </div>
            )}
          </>
        )}
      </Card>

      {/* Student Battle Performance (Full-width sortable table) */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Users className="h-4 w-4 text-brand-600" aria-hidden="true" />
            <h3 className="text-base font-semibold text-ink">
              {t("vocabBattle.reports.studentSummaryTitle", "Student Battle Performance")}
            </h3>
            {activeListOption && <Badge variant="brand">{activeListOption.title}</Badge>}
          </div>

          <Button
            size="sm"
            variant="secondary"
            onClick={() => setMatchmakingOpen(true)}
            disabled={report.matches.length === 0}
          >
            <Scale className="h-3.5 w-3.5" aria-hidden="true" />
            {t("vocabBattle.reports.recommendMatchups", "Recommend Matchups")}
          </Button>
        </CardHeader>

        {sortedStudentStats.length === 0 ? (
          <CardBody className="text-sm text-ink-muted">
            {t(
              "vocabBattle.reports.noMatchesInFilter",
              "No completed matches for this vocabulary list.",
            )}
          </CardBody>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line bg-surface-muted/60 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                <tr>
                  <SortableHeader
                    label={t("auth.student", "Student")}
                    sortKey="studentName"
                    activeKey={studentSort.key}
                    direction={studentSort.direction}
                    align="left"
                    onSort={handleStudentSort}
                  />
                  <SortableHeader
                    label={t("vocabBattle.reports.matchesCol", "Matches")}
                    sortKey="matchesPlayed"
                    activeKey={studentSort.key}
                    direction={studentSort.direction}
                    onSort={handleStudentSort}
                  />
                  <SortableHeader
                    label={t("vocabBattle.reports.winsCol", "Wins")}
                    sortKey="wins"
                    activeKey={studentSort.key}
                    direction={studentSort.direction}
                    onSort={handleStudentSort}
                  />
                  <SortableHeader
                    label={t("vocabBattle.reports.lossesCol", "Losses")}
                    sortKey="losses"
                    activeKey={studentSort.key}
                    direction={studentSort.direction}
                    onSort={handleStudentSort}
                  />
                  {hasAnyDraws && (
                    <SortableHeader
                      label={t("vocabBattle.reports.drawsCol", "Draws")}
                      sortKey="draws"
                      activeKey={studentSort.key}
                      direction={studentSort.direction}
                      onSort={handleStudentSort}
                    />
                  )}
                  <SortableHeader
                    label={t("vocabBattle.reports.winRateCol", "Win %")}
                    sortKey="winRatePct"
                    activeKey={studentSort.key}
                    direction={studentSort.direction}
                    onSort={handleStudentSort}
                  />
                  <SortableHeader
                    label={t("vocabBattle.reports.interceptsCol", "Intercepts")}
                    sortKey="intercepts"
                    activeKey={studentSort.key}
                    direction={studentSort.direction}
                    onSort={handleStudentSort}
                  />
                  <SortableHeader
                    label={t("vocabBattle.reports.dudsCol", "Dud taps")}
                    sortKey="duds"
                    activeKey={studentSort.key}
                    direction={studentSort.direction}
                    onSort={handleStudentSort}
                  />
                  <SortableHeader
                    label={t("vocabBattle.reports.missesCol", "Misses")}
                    sortKey="missedCount"
                    activeKey={studentSort.key}
                    direction={studentSort.direction}
                    onSort={handleStudentSort}
                  />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sortedStudentStats.map((st) => {
                  const winRateColor =
                    st.winRatePct >= 60
                      ? "text-success-600"
                      : st.winRatePct >= 40
                        ? "text-ink"
                        : "text-danger-600";

                  return (
                    <tr
                      key={st.studentId}
                      className="transition-colors hover:bg-surface-muted/40"
                    >
                      <td className="px-4 py-2.5 font-medium text-ink">{st.studentName}</td>
                      <td className="px-4 py-2.5 text-right text-ink-muted">
                        {st.matchesPlayed}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-success-600">
                        {st.wins}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-danger-600">
                        {st.losses}
                      </td>
                      {hasAnyDraws && (
                        <td className="px-4 py-2.5 text-right text-ink-muted">{st.draws}</td>
                      )}
                      <td className={`px-4 py-2.5 text-right font-semibold ${winRateColor}`}>
                        {st.winRatePct}%
                      </td>
                      <td className="px-4 py-2.5 text-right text-ink-muted">
                        {st.intercepts}
                        <span className="ml-1 text-xs text-ink-muted">
                          ({st.interceptRatePct}%)
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right text-warning-500">{st.duds}</td>
                      <td className="px-4 py-2.5 text-right text-danger-600">{st.missedCount}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Recent Matches */}
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-ink">
            {t("vocabBattle.reports.recentMatchesTitle", "Recent Matches")}
          </h3>
          {activeListOption && <Badge variant="brand">{activeListOption.title}</Badge>}
        </CardHeader>
        {reportView.matches.length === 0 ? (
          <CardBody className="text-sm text-ink-muted">
            {t(
              "vocabBattle.reports.noMatchesInFilter",
              "No completed matches for this vocabulary list.",
            )}
          </CardBody>
        ) : (
          <div className="grid max-h-96 grid-cols-1 overflow-y-auto md:grid-cols-2">
            {reportView.matches.slice(0, 20).map((m) => {
              const isDraw = m.winner_id === null;
              const winnerName =
                m.winner_id === m.host_id
                  ? m.host_name
                  : m.winner_id === m.guest_id
                    ? (m.guest_name ?? "Guest")
                    : t("vocabBattle.reports.drawBadge", "Draw");
              const hasHpScore = m.host_hp_remaining !== null && m.guest_hp_remaining !== null;

              return (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 text-sm md:odd:border-r"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">
                      {m.host_name} vs {m.guest_name ?? "Partner"}
                    </p>
                    <p className="truncate text-xs text-ink-muted">
                      {m.vocab_list_title}
                      {hasHpScore ? ` · HP ${m.host_hp_remaining}–${m.guest_hp_remaining}` : ""}
                      {m.completed_at
                        ? ` · ${new Date(m.completed_at).toLocaleDateString()}`
                        : ""}
                    </p>
                  </div>
                  <Badge variant={isDraw ? "neutral" : "success"} className="shrink-0">
                    {winnerName}
                  </Badge>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {matchmakingOpen && (
        <MatchmakingDialog
          open={matchmakingOpen}
          onClose={() => setMatchmakingOpen(false)}
          matches={report.matches}
          missedWords={report.missedWords}
          listOptions={listOptions}
          initialListKey={selectedListFilter}
        />
      )}
    </div>
  );
}
