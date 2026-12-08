import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, ChevronDown, ChevronUp, Copy, Scale, Shuffle, Users } from "lucide-react";
import { Badge, Button, Dialog, EmptyState, Select, useToast } from "../../ui";
import {
  filterMatchesByTimeframe,
  filterMatchesByVocabList,
  type VocabListFilterOption,
} from "../../../domain/vocabBattle/analytics";
import {
  computeStudentPerformanceRatings,
  formatMatchupsAsText,
  recommendBalancedMatchups,
  type MatchQualityTier,
  type StudentMatchmakingProfile,
} from "../../../domain/vocabBattle/matchmaking";
import type {
  VocabBattleMatchRecord,
  VocabBattleMissedWordRow,
} from "../../../domain/vocabBattle/types";
import type { MatchmakingTimeframe } from "../../../schemas/vocabBattle";

export interface MatchmakingDialogProps {
  open: boolean;
  onClose: () => void;
  matches: readonly VocabBattleMatchRecord[];
  missedWords: readonly VocabBattleMissedWordRow[];
  listOptions: readonly VocabListFilterOption[];
  initialListKey: string;
}

const QUALITY_BADGE_VARIANT: Record<MatchQualityTier, "success" | "brand" | "warning"> = {
  great: "success",
  good: "brand",
  fair: "warning",
};

interface StudentSlotProps {
  student: StudentMatchmakingProfile;
  align?: "left" | "right";
}

function StudentSlot({ student, align = "left" }: StudentSlotProps) {
  const { t } = useTranslation();
  const recordText =
    student.draws > 0
      ? t("vocabBattle.matchmaking.recordShortWithDraws", {
          wins: student.wins,
          losses: student.losses,
          draws: student.draws,
          defaultValue: "{{wins}}W–{{losses}}L–{{draws}}D",
        })
      : t("vocabBattle.matchmaking.recordShort", {
          wins: student.wins,
          losses: student.losses,
          defaultValue: "{{wins}}W–{{losses}}L",
        });

  const defenseText = t("vocabBattle.matchmaking.defensePct", {
    pct: student.interceptRatePct,
    defaultValue: "{{pct}}% def",
  });

  return (
    <div
      className={
        align === "right"
          ? "flex min-w-0 flex-col items-start gap-1 sm:items-end sm:text-right"
          : "flex min-w-0 flex-col items-start gap-1 text-left"
      }
    >
      <span className="w-full truncate text-sm font-semibold text-ink sm:text-base">
        {student.studentName}
      </span>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="neutral">
          {t("vocabBattle.matchmaking.ratingLabel", {
            score: student.skillScore,
            defaultValue: "Rating {{score}}",
          })}
        </Badge>
        <span className="text-xs text-ink-muted">
          {recordText} · {defenseText}
        </span>
      </div>
    </div>
  );
}

/**
 * Interactive modal that recommends balanced Vocab Battle pairs from historical
 * performance on a chosen vocabulary list and lets teachers adjust or copy pairs.
 */
export default function MatchmakingDialog({
  open,
  onClose,
  matches,
  missedWords,
  listOptions,
  initialListKey,
}: MatchmakingDialogProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const listSelectId = useId();
  const timeframeSelectId = useId();
  const copyTimerRef = useRef<number | null>(null);

  const [selectedListKey, setSelectedListKey] = useState<string>(() =>
    initialListKey !== "all" ? initialListKey : (listOptions[0]?.key ?? "all"),
  );
  const [timeframe, setTimeframe] = useState<MatchmakingTimeframe>("all");
  const [avoidRepeats, setAvoidRepeats] = useState<boolean>(true);
  const [shuffleSeed, setShuffleSeed] = useState<number>(0);
  const [excludedStudentIds, setExcludedStudentIds] = useState<Set<string>>(() => new Set());
  const [showStudentPicker, setShowStudentPicker] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const scopedMatches = useMemo(
    () => filterMatchesByTimeframe(filterMatchesByVocabList(matches, selectedListKey), timeframe),
    [matches, selectedListKey, timeframe],
  );

  const allProfiles = useMemo(
    () => computeStudentPerformanceRatings(scopedMatches, missedWords).profiles,
    [scopedMatches, missedWords],
  );

  const includedStudentIds = useMemo(
    () => allProfiles.filter((p) => !excludedStudentIds.has(p.studentId)).map((p) => p.studentId),
    [allProfiles, excludedStudentIds],
  );

  const recommendation = useMemo(
    () =>
      recommendBalancedMatchups({
        matches: scopedMatches,
        missedWords,
        options: {
          avoidRepeats,
          timeframe: "all",
          shuffleSeed,
          includedStudentIds,
        },
      }),
    [scopedMatches, missedWords, avoidRepeats, shuffleSeed, includedStudentIds],
  );

  const selectedListTitle = useMemo(() => {
    if (selectedListKey === "all") {
      return t("vocabBattle.reports.allLists", "All vocab lists");
    }
    return (
      listOptions.find((opt) => opt.key === selectedListKey)?.title ??
      t("vocabBattle.reports.allLists", "All vocab lists")
    );
  }, [selectedListKey, listOptions, t]);

  const toggleStudent = (studentId: string) => {
    setExcludedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) {
        next.delete(studentId);
      } else {
        next.add(studentId);
      }
      return next;
    });
  };

  const handleSelectAllStudents = () => {
    setExcludedStudentIds(new Set());
  };

  const handleClearAllStudents = () => {
    setExcludedStudentIds(new Set(allProfiles.map((p) => p.studentId)));
  };

  const handleCopyMatchups = async () => {
    if (recommendation.pairs.length === 0) return;

    const header = t("vocabBattle.matchmaking.copyHeader", {
      listTitle: selectedListTitle,
      defaultValue: "Vocab Battle Matchups — {{listTitle}}",
    });

    const text = formatMatchupsAsText(recommendation, header, {
      vs: t("vocabBattle.matchmaking.vs", "vs"),
      trioLine: (student, pairNumber) =>
        t("vocabBattle.matchmaking.trioCopyLine", {
          student,
          pairNumber,
          defaultValue: "3-Player Rotation: {{student}} -> join Match #{{pairNumber}}",
        }),
    });

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success(t("vocabBattle.matchmaking.copied", "Matchups copied to clipboard!"));
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      toast.error(t("vocabBattle.matchmaking.copyFailed", "Could not copy to clipboard."));
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      className="max-w-3xl"
      title={t("vocabBattle.matchmaking.title", "Balanced Matchmaking Recommendations")}
      description={t(
        "vocabBattle.matchmaking.description",
        "Suggested pairs matched by similar performance on this vocabulary list for you to call out in class — nothing is enforced in-game.",
      )}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={recommendation.pairs.length < 2}
              onClick={() => setShuffleSeed((prev) => prev + 1)}
            >
              <Shuffle className="h-4 w-4" aria-hidden="true" />
              {t("vocabBattle.matchmaking.shuffle", "Shuffle alternatives")}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={recommendation.pairs.length === 0}
              onClick={handleCopyMatchups}
            >
              {copied ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              {t("vocabBattle.matchmaking.copy", "Copy matchups")}
            </Button>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose}>
            {t("common.close")}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Controls Panel */}
        <div className="space-y-3 rounded-xl border border-line bg-surface-muted/50 p-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor={listSelectId}
                className="block text-xs font-semibold uppercase tracking-wider text-ink-muted"
              >
                {t("vocabBattle.matchmaking.vocabListLabel", "Vocabulary list")}
              </label>
              <Select
                id={listSelectId}
                value={selectedListKey}
                onChange={(e) => {
                  setSelectedListKey(e.target.value);
                  setShuffleSeed(0);
                }}
              >
                {listOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.title} ({opt.matchCount})
                  </option>
                ))}
                <option value="all">{t("vocabBattle.reports.allLists", "All vocab lists")}</option>
              </Select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor={timeframeSelectId}
                className="block text-xs font-semibold uppercase tracking-wider text-ink-muted"
              >
                {t("vocabBattle.matchmaking.timeframeLabel", "Match history")}
              </label>
              <Select
                id={timeframeSelectId}
                value={timeframe}
                onChange={(e) => {
                  setTimeframe(e.target.value as MatchmakingTimeframe);
                  setShuffleSeed(0);
                }}
              >
                <option value="all">{t("vocabBattle.matchmaking.timeframeAll", "All time")}</option>
                <option value="today">{t("vocabBattle.matchmaking.timeframeToday", "Today")}</option>
                <option value="7d">{t("vocabBattle.matchmaking.timeframe7d", "Last 7 days")}</option>
                <option value="30d">
                  {t("vocabBattle.matchmaking.timeframe30d", "Last 30 days")}
                </option>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-ink">
              <input
                type="checkbox"
                checked={avoidRepeats}
                onChange={(e) => setAvoidRepeats(e.target.checked)}
                className="h-4 w-4 rounded border-line text-brand-600 focus:ring-2 focus:ring-accent-500"
              />
              <span>
                {t("vocabBattle.matchmaking.avoidRepeats", "Avoid repeat opponents")}
              </span>
            </label>

            <Button
              variant="ghost"
              size="sm"
              disabled={allProfiles.length === 0}
              onClick={() => setShowStudentPicker((prev) => !prev)}
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              {t("vocabBattle.matchmaking.adjustStudents", {
                selected: includedStudentIds.length,
                total: allProfiles.length,
                defaultValue: "Participating students ({{selected}}/{{total}})",
              })}
              {showStudentPicker ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </Button>
          </div>

          {showStudentPicker && allProfiles.length > 0 && (
            <div className="space-y-2 border-t border-line pt-3">
              <div className="flex items-center justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={handleSelectAllStudents}>
                  {t("vocabBattle.matchmaking.selectAll", "Select all")}
                </Button>
                <Button variant="ghost" size="sm" onClick={handleClearAllStudents}>
                  {t("vocabBattle.matchmaking.clearAll", "Clear all")}
                </Button>
              </div>
              <div className="flex max-h-36 flex-wrap gap-2 overflow-y-auto">
                {allProfiles.map((profile) => {
                  const included = !excludedStudentIds.has(profile.studentId);
                  return (
                    <label
                      key={profile.studentId}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                        included
                          ? "border-brand-300 bg-brand-50 text-brand-800"
                          : "border-line bg-surface text-ink-muted"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={included}
                        onChange={() => toggleStudent(profile.studentId)}
                        className="h-3.5 w-3.5 rounded border-line text-brand-600 focus:ring-2 focus:ring-accent-500"
                      />
                      <span>{profile.studentName}</span>
                      <span className="text-ink-muted">({profile.skillScore})</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Summary & Formula Strip */}
        {recommendation.pairs.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="brand">
                {t("vocabBattle.matchmaking.summaryPairs", {
                  count: recommendation.summary.pairCount,
                  defaultValue: "{{count}} pairs",
                })}
              </Badge>
              <Badge variant="neutral">
                {t("vocabBattle.matchmaking.summaryAvgGap", {
                  gap: recommendation.summary.avgSkillGap,
                  defaultValue: "Avg skill gap: {{gap}} pts",
                })}
              </Badge>
              <Badge
                variant={
                  recommendation.summary.freshPairCount === recommendation.summary.pairCount
                    ? "success"
                    : "warning"
                }
              >
                {t("vocabBattle.matchmaking.summaryFresh", {
                  fresh: recommendation.summary.freshPairCount,
                  total: recommendation.summary.pairCount,
                  defaultValue: "{{fresh}}/{{total}} new matchups",
                })}
              </Badge>
            </div>
            <p className="text-xs text-ink-muted">
              {t(
                "vocabBattle.matchmaking.formulaNote",
                "Rating (0–100) combines defense accuracy (45%), win record (35%), and remaining ship HP (20%) on this vocab list.",
              )}
            </p>
          </div>
        )}

        {/* Pairs List or Empty State */}
        {recommendation.pairs.length === 0 ? (
          <EmptyState
            icon={<Scale className="h-6 w-6" aria-hidden="true" />}
            title={t("vocabBattle.matchmaking.notEnoughStudentsTitle", "Need at least 2 students")}
            description={t(
              "vocabBattle.matchmaking.notEnoughStudentsDesc",
              "Have at least two students complete a Vocab Battle on this list (or broaden the timeframe / select more students) to generate balanced matchups.",
            )}
          />
        ) : (
          <div className="max-h-[45vh] space-y-2.5 overflow-y-auto pr-1">
            {recommendation.pairs.map((pair) => {
              const qualityLabel =
                pair.quality === "great"
                  ? t("vocabBattle.matchmaking.qualityGreat", "Great match")
                  : pair.quality === "good"
                    ? t("vocabBattle.matchmaking.qualityGood", "Good match")
                    : t("vocabBattle.matchmaking.qualityFair", "Best available");

              return (
                <div
                  key={`${pair.studentA.studentId}-${pair.studentB.studentId}`}
                  className="space-y-2.5 rounded-xl border border-line bg-surface p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="neutral">
                        {t("vocabBattle.matchmaking.matchNumber", {
                          num: pair.pairNumber,
                          defaultValue: "Match #{{num}}",
                        })}
                      </Badge>
                      <Badge variant={QUALITY_BADGE_VARIANT[pair.quality]}>{qualityLabel}</Badge>
                    </div>
                    <Badge variant={pair.priorMeetings === 0 ? "success" : "warning"}>
                      {pair.priorMeetings === 0
                        ? t("vocabBattle.matchmaking.newMatchup", "New matchup")
                        : t("vocabBattle.matchmaking.playedBefore", {
                            count: pair.priorMeetings,
                            defaultValue: "Played {{count}}x",
                          })}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[1fr_auto_1fr] sm:gap-4">
                    <StudentSlot student={pair.studentA} align="left" />
                    <span className="text-xs font-bold uppercase tracking-wider text-ink-muted sm:text-center">
                      {t("vocabBattle.matchmaking.vs", "vs")}
                    </span>
                    <StudentSlot student={pair.studentB} align="right" />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Odd Student Trio Suggestion */}
        {recommendation.unpairedStudent &&
          recommendation.suggestedTrioPairNumber !== null &&
          recommendation.pairs.length > 0 && (
            <div className="rounded-xl border border-brand-200 bg-brand-50/60 p-3.5">
              <p className="text-sm font-semibold text-brand-800">
                {t(
                  "vocabBattle.matchmaking.trioTitle",
                  "Odd number of students — 3-player rotation",
                )}
              </p>
              <p className="mt-1 text-xs text-ink">
                {t("vocabBattle.matchmaking.trioDesc", {
                  student: recommendation.unpairedStudent.studentName,
                  score: recommendation.unpairedStudent.skillScore,
                  pairNumber: recommendation.suggestedTrioPairNumber,
                  defaultValue:
                    "{{student}} (Rating {{score}}) can rotate in with Match #{{pairNumber}} (closest skill match) or pair with the teacher.",
                })}
              </p>
            </div>
          )}
      </div>
    </Dialog>
  );
}
