import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import {
  Anchor,
  ArrowRight,
  Clock,
  Heart,
  Layers,
  Play,
  RefreshCw,
  Shield,
  Swords,
  X,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  IconButton,
  Input,
  PageHeader,
  Skeleton,
  useToast,
} from "../ui";
import {
  cancelBattleMatch,
  createBattleMatch,
  fetchActiveTeacherBattlePreview,
  fetchStudentActiveBattleMatch,
  joinBattleMatch,
  type ActiveTeacherBattlePreview,
} from "../../infrastructure/vocabBattleRepository";
import { subscribeTeacherBattleSettings } from "../../infrastructure/vocabBattleRealtime";
import { supabase } from "../../supabaseClient";
import { BattlePinSchema } from "../../schemas/vocabBattle";
import type { VocabBattleMatchRecord } from "../../domain/vocabBattle/types";

export interface VocabBattleLobbyProps {
  appState: {
    currentUser?: {
      id: string;
      teacher_id?: string | null;
      approved?: boolean | null;
      name?: string | null;
    } | null;
  };
}

function mapRpcErrorKey(message: string): string {
  if (message.includes("MATCH_NOT_FOUND")) return "vocabBattle.errors.matchNotFound";
  if (message.includes("CANNOT_JOIN_OWN_MATCH")) return "vocabBattle.errors.cannotJoinOwn";
  if (message.includes("DIFFERENT_SCHOOL")) return "vocabBattle.errors.differentSchool";
  if (message.includes("NO_ACTIVE_VOCAB_LIST")) return "vocabBattle.errors.noActiveList";
  if (message.includes("NO_TEACHER_LINKED")) return "vocabBattle.errors.noTeacherLinked";
  return "";
}

export default function VocabBattleLobby({ appState }: VocabBattleLobbyProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const student = appState?.currentUser;

  const [preview, setPreview] = useState<ActiveTeacherBattlePreview | null>(null);
  const [activeMatch, setActiveMatch] = useState<VocabBattleMatchRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);

  const studentId = student?.id;
  const teacherId = student?.teacher_id;
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const lastRefreshAtRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshLobby = useCallback(async () => {
    if (!studentId) return;
    lastRefreshAtRef.current = Date.now();
    const seq = ++requestSeqRef.current;
    try {
      const [teacherPreview, ongoing] = await Promise.all([
        fetchActiveTeacherBattlePreview(teacherId),
        fetchStudentActiveBattleMatch(studentId),
      ]);
      if (!mountedRef.current || seq !== requestSeqRef.current) return;
      lastRefreshAtRef.current = Date.now();
      setPreview(teacherPreview);
      setActiveMatch(ongoing);
    } catch (err) {
      console.warn("[VocabBattleLobby] Load error:", err);
    }
  }, [studentId, teacherId]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshLobby();
    } finally {
      if (mountedRef.current) setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!studentId) return;
    let cancelled = false;
    const seq = ++requestSeqRef.current;

    const run = async () => {
      try {
        const [teacherPreview, ongoing] = await Promise.all([
          fetchActiveTeacherBattlePreview(teacherId),
          fetchStudentActiveBattleMatch(studentId),
        ]);
        if (cancelled || seq !== requestSeqRef.current) return;
        lastRefreshAtRef.current = Date.now();
        setPreview(teacherPreview);
        setActiveMatch(ongoing);
      } catch (err) {
        console.warn("[VocabBattleLobby] Load error:", err);
      } finally {
        if (!cancelled && seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [studentId, teacherId]);

  // Live updates when the teacher changes the active list or battle settings
  useEffect(() => {
    if (!studentId || !teacherId) return;

    const unsubscribe = subscribeTeacherBattleSettings({
      teacherId,
      onSettingsUpdated: () => {
        void refreshLobby();
      },
    });

    const handleVisibilityOrFocus = () => {
      if (document.hidden || document.visibilityState !== "visible") return;
      // Avoid double-fetching when focus and visibilitychange fire back-to-back
      if (Date.now() - lastRefreshAtRef.current < 400) return;
      void refreshLobby();
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    // Back off safety-net poll to 60s when Broadcast is subscribed, 15s fallback if disconnected
    const settingsTopic = `vocab-battle-settings:${teacherId}`;
    const pollTimer = window.setInterval(() => {
      if (document.hidden || document.visibilityState !== "visible") return;
      const channels = supabase.getChannels?.() ?? [];
      const settingsChannel = channels.find(
        (ch) => ch.topic === `realtime:${settingsTopic}` || ch.topic === settingsTopic,
      );
      const isSubscribed = settingsChannel?.state === "joined";
      const minIntervalMs = isSubscribed ? 60_000 : 15_000;
      if (Date.now() - lastRefreshAtRef.current >= minIntervalMs) {
        void refreshLobby();
      }
    }, 15_000);

    return () => {
      unsubscribe();
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.clearInterval(pollTimer);
    };
  }, [studentId, teacherId, refreshLobby]);

  const handleCreateMatch = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const match = await createBattleMatch();
      navigate(`/student/vocab-battle/${encodeURIComponent(match.id)}`);
    } catch (err) {
      const raw = err instanceof Error ? err.message : "";
      const key = mapRpcErrorKey(raw);
      toast.error(key ? t(key) : raw || t("errors.somethingWentWrong"));
    } finally {
      setCreating(false);
    }
  };

  const handleJoinMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = BattlePinSchema.safeParse(pinInput);
    if (!parsed.success) {
      setPinError(
        t("vocabBattle.lobby.invalidPin", "Enter the 4-character match code from your partner."),
      );
      return;
    }

    setPinError(null);
    setJoining(true);
    try {
      const match = await joinBattleMatch(parsed.data);
      navigate(`/student/vocab-battle/${encodeURIComponent(match.id)}`);
    } catch (err) {
      const raw = err instanceof Error ? err.message : "";
      const key = mapRpcErrorKey(raw);
      setPinError(key ? t(key) : raw || t("errors.somethingWentWrong"));
    } finally {
      setJoining(false);
    }
  };

  const handleDismissOngoing = async () => {
    if (!activeMatch) return;
    try {
      await cancelBattleMatch(activeMatch.id);
    } catch {
      // Ignore cancel error
    }
    setActiveMatch(null);
  };

  return (
    <div className="min-h-screen bg-canvas">
      <PageHeader
        title={t("vocabBattle.lobby.title", "Vocab Battle")}
        description={t(
          "vocabBattle.lobby.subtitle",
          "Challenge a classmate to a head-to-head 3D battleship vocabulary duel.",
        )}
      />

      <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
        {/* Rejoin Active Match Banner */}
        {activeMatch && (
          <Card className="border-amber-300 bg-amber-50">
            <CardBody className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <RefreshCw className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-amber-950">
                    {t("vocabBattle.lobby.activeFound", "Active Vocab Battle found")}
                  </p>
                  <p className="text-sm text-amber-900">
                    {activeMatch.vocab_list_title} · {t("session.pin")}:{" "}
                    <span className="font-mono font-bold">{activeMatch.pin}</span>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  onClick={() =>
                    navigate(`/student/vocab-battle/${encodeURIComponent(activeMatch.id)}`)
                  }
                >
                  {t("vocabBattle.lobby.rejoin", "Rejoin battle")}
                </Button>
                <IconButton
                  variant="secondary"
                  aria-label={t("student.dismissActiveSession", "Dismiss")}
                  onClick={handleDismissOngoing}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </IconButton>
              </div>
            </CardBody>
          </Card>
        )}

        {/* Active Teacher Battle Config Banner */}
        {loading ? (
          <Card>
            <CardBody className="space-y-3">
              <Skeleton className="h-6 w-1/3" />
              <Skeleton className="h-12 w-full" />
            </CardBody>
          </Card>
        ) : preview ? (
          <Card className="border-brand-200 bg-gradient-to-br from-brand-50 via-surface to-surface">
            <CardBody className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge variant="brand">
                    <Swords className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("vocabBattle.lobby.classDeck", "Class battle deck")}
                  </Badge>
                </div>
                <h2 className="text-lg font-bold text-ink">{preview.listTitle}</h2>
                <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-ink-muted">
                  <span className="inline-flex items-center gap-1">
                    <Layers className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
                    {preview.wordCount} {t("vocabBattle.wordsLabel", "words")}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Heart className="h-3.5 w-3.5 text-danger-600" aria-hidden="true" />
                    {preview.shipHealth} HP
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
                    {preview.torpedoTravelSeconds}s
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Shield className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
                    {preview.defenseOptionCount === 0
                      ? t("vocabBattle.teacher.allWordsOption", "All")
                      : t("vocabBattle.teacher.choiceCountOption", {
                          count: preview.defenseOptionCount,
                          defaultValue: "{{count}} words",
                        })}
                  </span>
                </div>
              </div>
              <Button
                size="sm"
                variant="secondary"
                className="shrink-0 self-start sm:self-center"
                loading={refreshing}
                onClick={() => void handleManualRefresh()}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {t("common.refresh", "Refresh")}
              </Button>
            </CardBody>
          </Card>
        ) : (
          <EmptyState
            icon={<Anchor className="h-6 w-6" aria-hidden="true" />}
            title={t("vocabBattle.lobby.noDeckTitle", "Waiting for teacher setup")}
            description={t(
              "vocabBattle.lobby.noDeckDesc",
              "Your teacher has not selected an active Vocab Battle word list yet. You can still join a classmate's code if they created one.",
            )}
            primaryAction={{
              label: t("common.refresh", "Refresh"),
              onClick: () => void handleManualRefresh(),
            }}
          />
        )}

        {/* Pair-Work Create & Join Cards */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Create Match */}
          <Card>
            <CardHeader>
              <h2 className="text-base font-bold text-ink">
                {t("vocabBattle.lobby.createCardTitle", "1. Host a New Battle")}
              </h2>
            </CardHeader>
            <CardBody className="flex flex-col justify-between gap-5">
              <p className="text-sm text-ink-muted">
                {t(
                  "vocabBattle.lobby.createCardDesc",
                  "Start a match to get a short 4-character code. Share it with your partner so they can join from their iPad.",
                )}
              </p>
              <Button
                size="lg"
                className="h-12 w-full"
                disabled={!preview}
                loading={creating}
                onClick={handleCreateMatch}
              >
                <Play className="h-5 w-5" aria-hidden="true" />
                {t("vocabBattle.lobby.createButton", "Create Match & Get Code")}
              </Button>
            </CardBody>
          </Card>

          {/* Join Match */}
          <Card>
            <CardHeader>
              <h2 className="text-base font-bold text-ink">
                {t("vocabBattle.lobby.joinCardTitle", "2. Join Partner's Battle")}
              </h2>
            </CardHeader>
            <CardBody>
              <form onSubmit={handleJoinMatch} className="space-y-4">
                <Field
                  label={t("vocabBattle.lobby.pinLabel", "Partner's 4-character code")}
                  error={pinError}
                >
                  <Input
                    type="text"
                    maxLength={4}
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    value={pinInput}
                    onChange={(e) => {
                      const clean = e.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9]/g, "")
                        .slice(0, 4);
                      setPinInput(clean);
                      if (pinError) setPinError(null);
                    }}
                    placeholder="ABCD"
                    className="h-12 text-center font-mono text-2xl font-bold tracking-[0.35em] uppercase"
                  />
                </Field>
                <Button
                  type="submit"
                  size="lg"
                  variant="secondary"
                  className="h-12 w-full"
                  loading={joining}
                >
                  {t("vocabBattle.lobby.joinButton", "Join Battle")}
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </Button>
              </form>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
