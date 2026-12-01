import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import {
  Anchor,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Crosshair,
  Flame,
  Heart,
  LogOut,
  RotateCcw,
  Shield,
  ShieldAlert,
  Swords,
  Trophy,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Badge, Button, Card, CardBody, Spinner, useToast } from "../ui";
import ConfirmModal from "../common/ConfirmModal";
import { useVocabBattleMatch } from "../../hooks/useVocabBattleMatch";
import BattleCanvas3D from "./three/BattleCanvas3D";

export interface VocabBattleArenaProps {
  appState: {
    currentUser?: {
      id: string;
      name?: string | null;
    } | null;
  };
}

export default function VocabBattleArena({ appState }: VocabBattleArenaProps) {
  const { matchId } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const toast = useToast();
  const userId = appState?.currentUser?.id;

  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);

  const {
    match,
    battleState,
    myRole,
    loading,
    error,
    isOpponentOnline,
    flightRemainingMs,
    dudCooldownRemainingMs,
    creatingRematch,
    activeDefensePairs,
    itemsById,
    fireTorpedo,
    submitDefenseChoice,
    requestRematch,
    leaveMatch,
    registerSceneListener,
  } = useVocabBattleMatch({
    matchId,
    userId,
    onRematchNavigate: (nextId) => {
      navigate(`/student/vocab-battle/${encodeURIComponent(nextId)}`, { replace: true });
    },
  });

  const handleCopyPin = async () => {
    if (!match?.pin) return;
    try {
      await navigator.clipboard.writeText(match.pin);
      toast.success(t("vocabBattle.arena.pinCopied", "Match code copied!"));
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleConfirmLeave = async () => {
    setShowLeaveConfirm(false);
    await leaveMatch();
    navigate("/student/vocab-battle");
  };

  const myAmmoItems = useMemo(() => {
    if (!battleState || !myRole) return [];
    const ammoIds = myRole === "host" ? battleState.hostAmmoIds : battleState.guestAmmoIds;
    return ammoIds
      .map((id) => itemsById.get(id))
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
  }, [battleState, myRole, itemsById]);

  if (loading) {
    return (
      <div className="flex h-[100dvh] w-full flex-col items-center justify-center gap-3 bg-canvas p-6">
        <Spinner size="lg" label={t("common.loading")} />
        <p className="text-sm font-medium text-ink-muted">
          {t("vocabBattle.arena.loading", "Preparing your battleship...")}
        </p>
      </div>
    );
  }

  if (error || !match || !myRole) {
    return (
      <div className="flex h-[100dvh] w-full items-center justify-center bg-canvas p-6">
        <Card className="w-full max-w-md">
          <CardBody className="space-y-4 p-6 text-center">
            <ShieldAlert className="mx-auto h-10 w-10 text-danger-600" aria-hidden="true" />
            <h1 className="text-lg font-bold text-ink">
              {t("vocabBattle.arena.unavailableTitle", "Match unavailable")}
            </h1>
            <p className="text-sm text-ink-muted">{error ?? "Could not join this match."}</p>
            <Button className="w-full" onClick={() => navigate("/student/vocab-battle")}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {t("vocabBattle.arena.backToLobby", "Back to Vocab Battle")}
            </Button>
          </CardBody>
        </Card>
      </div>
    );
  }

  if (match.status === "cancelled") {
    return (
      <div className="flex h-[100dvh] w-full items-center justify-center bg-canvas p-6">
        <Card className="w-full max-w-md">
          <CardBody className="space-y-4 p-6 text-center">
            <Anchor className="mx-auto h-10 w-10 text-brand-600" aria-hidden="true" />
            <h1 className="text-lg font-bold text-ink">
              {t("vocabBattle.arena.cancelledTitle", "Match ended")}
            </h1>
            <p className="text-sm text-ink-muted">
              {t("vocabBattle.arena.cancelledDesc", "A player left the battle.")}
            </p>
            <Button className="w-full" onClick={() => navigate("/student/vocab-battle")}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {t("vocabBattle.arena.backToLobby", "Back to Vocab Battle")}
            </Button>
          </CardBody>
        </Card>
      </div>
    );
  }

  // Waiting room for Host until partner joins with 4-char PIN
  if (match.status === "waiting") {
    return (
      <div className="flex min-h-[100dvh] w-full items-center justify-center bg-canvas p-4 sm:p-6">
        <Card className="w-full max-w-lg border-brand-200">
          <CardBody className="space-y-6 p-6 sm:p-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-600">
              <Swords className="h-7 w-7" aria-hidden="true" />
            </div>

            <div className="space-y-1">
              <h1 className="text-2xl font-bold text-ink">
                {t("vocabBattle.waiting.title", "Waiting for Partner")}
              </h1>
              <p className="text-sm text-ink-muted">
                {t(
                  "vocabBattle.waiting.subtitle",
                  "Have your partner enter this code on their iPad to start:",
                )}
              </p>
            </div>

            <div className="rounded-2xl border-2 border-brand-200 bg-brand-50/70 px-6 py-5">
              <p className="text-xs font-semibold uppercase tracking-widest text-brand-700">
                {t("vocabBattle.waiting.codeLabel", "Match Code")}
              </p>
              <p className="mt-1 font-mono text-5xl font-black tracking-[0.28em] text-brand-900">
                {match.pin}
              </p>
              <div className="mt-4 flex justify-center">
                <Button size="sm" variant="secondary" onClick={handleCopyPin}>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t("vocabBattle.waiting.copyCode", "Copy code")}
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap justify-center gap-2 text-xs text-ink-muted">
              <Badge variant="brand">{match.vocab_list_title}</Badge>
              <Badge variant="neutral">{match.settings_snapshot.shipHealth} HP</Badge>
              <Badge variant="neutral">{match.settings_snapshot.torpedoTravelSeconds}s</Badge>
            </div>

            <div className="flex items-center justify-center gap-2 text-sm font-medium text-brand-700">
              <Spinner size="sm" />
              <span>{t("vocabBattle.waiting.listening", "Ready — waiting for opponent to join...")}</span>
            </div>

            <Button variant="ghost" className="w-full" onClick={handleConfirmLeave}>
              {t("common.cancel")}
            </Button>
          </CardBody>
        </Card>
      </div>
    );
  }

  if (!battleState) return null;

  const maxHp = match.settings_snapshot.shipHealth;
  const myHp = myRole === "host" ? battleState.hostHp : battleState.guestHp;
  const enemyHp = myRole === "host" ? battleState.guestHp : battleState.hostHp;
  const myName = myRole === "host" ? match.host_name : (match.guest_name ?? "You");
  const enemyName = myRole === "host" ? (match.guest_name ?? "Partner") : match.host_name;

  const isMyTurnToAttack = battleState.attackerRole === myRole;
  const isTorpedoInFlight = battleState.phase === "torpedo_in_flight" && Boolean(battleState.activeShot);
  const isDefendingNow = isTorpedoInFlight && !isMyTurnToAttack;
  const isWatchingMyShot = isTorpedoInFlight && isMyTurnToAttack;
  const isDudLocked = dudCooldownRemainingMs > 0;
  const isFinished = battleState.phase === "finished";
  const didIWin = battleState.winnerRole === myRole;

  const myShots = myRole === "host" ? battleState.hostShotsFired : battleState.guestShotsFired;
  const myIntercepts = myRole === "host" ? battleState.hostIntercepts : battleState.guestIntercepts;
  const myMissedWords = battleState.missedWords.filter((m) => m.defenderRole === myRole);

  const activeShot = battleState.activeShot;
  const flightPct =
    activeShot && activeShot.travelDurationMs > 0
      ? Math.max(0, Math.min(100, (flightRemainingMs / activeShot.travelDurationMs) * 100))
      : 0;

  return (
    <div
      className="flex h-[100dvh] w-full flex-col overflow-hidden select-none bg-canvas md:landscape:flex-row"
      style={{ touchAction: "manipulation" }}
    >
      {/* 3D Battlefield Panel (Pinned) */}
      <div className="relative h-[40dvh] w-full shrink-0 md:landscape:h-full md:landscape:w-[46%]">
        <BattleCanvas3D
          myRole={myRole}
          hostHp={battleState.hostHp}
          guestHp={battleState.guestHp}
          maxHp={maxHp}
          activeTorpedoJa={activeShot?.ja ?? null}
          isIncomingToMe={isDefendingNow}
          flightRemainingMs={flightRemainingMs}
          flightDurationMs={activeShot?.travelDurationMs ?? 0}
          registerSceneListener={registerSceneListener}
        />

        {/* Compact Top Battle HUD */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-2 p-2.5 sm:p-3">
          <div className="flex items-start justify-between gap-2">
            {/* My Ship HP */}
            <div className="pointer-events-auto min-w-0 flex-1 rounded-xl border border-white/20 bg-brand-900/80 px-3 py-2 text-white backdrop-blur-md">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                <span className="truncate">{myName}</span>
                <span className="inline-flex items-center gap-1 shrink-0">
                  <Heart className="h-3.5 w-3.5 text-brand-300" aria-hidden="true" />
                  {myHp}/{maxHp}
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-brand-400 transition-all duration-300"
                  style={{ width: `${(myHp / Math.max(1, maxHp)) * 100}%` }}
                />
              </div>
            </div>

            {/* Leave / Status Controls */}
            <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
              <span
                title={
                  isOpponentOnline
                    ? t("vocabBattle.arena.partnerOnline", "Partner connected")
                    : t("vocabBattle.arena.partnerReconnecting", "Reconnecting...")
                }
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-brand-900/80 text-white backdrop-blur-md"
              >
                {isOpponentOnline ? (
                  <Wifi className="h-4 w-4 text-success-600" aria-hidden="true" />
                ) : (
                  <WifiOff className="h-4 w-4 text-warning-500 animate-pulse" aria-hidden="true" />
                )}
              </span>
              <button
                type="button"
                onClick={() => setShowLeaveConfirm(true)}
                aria-label={t("vocabBattle.arena.leaveMatch", "Leave match")}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-brand-900/80 text-white transition hover:bg-danger-600"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Enemy Ship HP */}
            <div className="pointer-events-auto min-w-0 flex-1 rounded-xl border border-white/20 bg-brand-900/80 px-3 py-2 text-white backdrop-blur-md">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                <span className="truncate">{enemyName}</span>
                <span className="inline-flex items-center gap-1 shrink-0">
                  <Heart className="h-3.5 w-3.5 text-danger-600" aria-hidden="true" />
                  {enemyHp}/{maxHp}
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-danger-600 transition-all duration-300"
                  style={{ width: `${(enemyHp / Math.max(1, maxHp)) * 100}%` }}
                />
              </div>
            </div>
          </div>

          {/* Turn & Streak Pill */}
          <div className="flex justify-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-brand-900/85 px-3.5 py-1 text-xs font-bold text-white shadow-sm backdrop-blur-md">
              {isDefendingNow ? (
                <>
                  <ShieldAlert className="h-3.5 w-3.5 text-danger-600" aria-hidden="true" />
                  <span>{t("vocabBattle.arena.incomingAlert", "DEFEND YOUR SHIP!")}</span>
                </>
              ) : isMyTurnToAttack ? (
                <>
                  <Crosshair className="h-3.5 w-3.5 text-brand-300" aria-hidden="true" />
                  <span>{t("vocabBattle.arena.yourAttackTurn", "Your Attack Turn")}</span>
                  {battleState.attackerStreak > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-warning-500 px-2 py-0.5 text-[11px] text-ink">
                      <Flame className="h-3 w-3" aria-hidden="true" />
                      {battleState.attackerStreak}/3
                    </span>
                  )}
                </>
              ) : (
                <>
                  <Shield className="h-3.5 w-3.5 text-brand-300" aria-hidden="true" />
                  <span>
                    {t("vocabBattle.arena.enemyAiming", {
                      name: enemyName,
                      defaultValue: "{{name}} is aiming...",
                    })}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Learning Pause Overlay on Hull Impact */}
        {battleState.phase === "learning_pause" && battleState.lastMissedPair && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-brand-900/65 p-4 backdrop-blur-sm animate-fadeIn">
            <div className="w-full max-w-sm rounded-2xl border-2 border-warning-500 bg-surface p-5 text-center shadow-pop">
              <Badge variant="warning">
                {battleState.lastMissedPair.defenderRole === myRole
                  ? t("vocabBattle.arena.directHitYou", "Your ship was hit! (-1 HP)")
                  : t("vocabBattle.arena.directHitEnemy", "Direct hit! (-1 HP)")}
              </Badge>
              <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                {t("vocabBattle.arena.rememberWord", "Word Review")}
              </p>
              <p className="mt-1 text-2xl font-bold text-ink">{battleState.lastMissedPair.ja}</p>
              <p className="mt-1 text-lg font-semibold text-brand-700">
                {battleState.lastMissedPair.en}
              </p>
              {battleState.turnSwitchedByStreakCap && (
                <p className="mt-3 rounded-lg bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-800">
                  {t(
                    "vocabBattle.arena.streakCapSwitch",
                    "3-shot streak complete! Turn switches now.",
                  )}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Interactive Word Deck Panel */}
      <div className="flex min-h-0 flex-1 flex-col border-t border-line bg-surface md:landscape:border-l md:landscape:border-t-0">
        {isDefendingNow && activeShot ? (
          /* DEFENSE DECK */
          <>
            <div className="border-b border-line bg-danger-600/10 px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-danger-600">
                    {t("vocabBattle.arena.defenseDeckLabel", "Defense Deck — Tap matching English!")}
                  </p>
                  <p className="truncate text-xl font-black text-ink sm:text-2xl">
                    {activeShot.ja}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <span className="font-mono text-lg font-bold text-danger-600">
                    {(flightRemainingMs / 1000).toFixed(1)}s
                  </span>
                </div>
              </div>

              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                <div
                  className="h-full bg-danger-600 transition-none"
                  style={{ width: `${flightPct}%` }}
                />
              </div>

              {/* Reserved status slot so cooldown never causes layout shift */}
              <div className="mt-1.5 h-5 text-xs font-semibold">
                {isDudLocked ? (
                  <span className="text-warning-500">
                    {t("vocabBattle.arena.dudCooldown", {
                      sec: (dudCooldownRemainingMs / 1000).toFixed(1),
                      defaultValue: "Dud! Interceptor reloading ({{sec}}s)...",
                    })}
                  </span>
                ) : (
                  <span className="text-ink-muted">
                    {t(
                      "vocabBattle.arena.tapBeforeImpact",
                      "Tap the correct translation before impact!",
                    )}
                  </span>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 sm:p-4">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {activeDefensePairs.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isDudLocked}
                    onClick={() => submitDefenseChoice(opt.id)}
                    className={`min-h-[54px] rounded-xl border-2 px-3 py-2.5 text-center text-sm sm:text-base font-bold transition-transform active:scale-95 ${
                      isDudLocked
                        ? "cursor-not-allowed border-line bg-surface-muted text-ink-muted opacity-60"
                        : "border-brand-200 bg-surface text-ink shadow-sm hover:border-brand-500 hover:bg-brand-50"
                    }`}
                  >
                    <span className="line-clamp-2 break-words">{opt.en}</span>
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : isWatchingMyShot && activeShot ? (
          /* ATTACKER WATCHING TORPEDO IN FLIGHT */
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <div className="w-full max-w-sm space-y-4 rounded-2xl border border-brand-200 bg-brand-50/60 p-6">
              <Badge variant="brand">
                {t("vocabBattle.arena.torpedoInFlight", "Torpedo in flight!")}
              </Badge>
              <p className="text-2xl font-black text-ink">{activeShot.ja}</p>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface">
                <div
                  className="h-full bg-brand-600 transition-none"
                  style={{ width: `${flightPct}%` }}
                />
              </div>
              <p className="font-mono text-sm font-semibold text-brand-800">
                {(flightRemainingMs / 1000).toFixed(1)}s
              </p>
              <p className="text-xs text-ink-muted">
                {t("vocabBattle.arena.waitingForOpponent", {
                  name: enemyName,
                  defaultValue: "Waiting to see if {{name}} can intercept...",
                })}
              </p>
            </div>
          </div>
        ) : isMyTurnToAttack && battleState.phase === "attack_select" ? (
          /* ATTACKER ARTILLERY ROOM */
          <>
            <div className="flex items-center justify-between gap-2 border-b border-line bg-brand-50/70 px-4 py-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-brand-700">
                  {t("vocabBattle.arena.artilleryTitle", "Artillery Room — Fire a Torpedo!")}
                </p>
                <p className="text-xs text-ink-muted">
                  {t(
                    "vocabBattle.arena.artilleryHint",
                    "Tap any Japanese word to launch it at your opponent.",
                  )}
                </p>
              </div>
              <Badge variant="brand" className="shrink-0">
                {t("vocabBattle.arena.ammoRemaining", {
                  count: myAmmoItems.length,
                  defaultValue: "{{count}} left",
                })}
              </Badge>
            </div>

            <div className="flex-1 overflow-y-auto p-3 sm:p-4">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {myAmmoItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => fireTorpedo(item.id)}
                    className="min-h-[50px] rounded-xl border-2 border-line bg-surface px-3 py-2.5 text-center text-sm sm:text-base font-bold text-ink shadow-sm transition hover:border-brand-500 hover:bg-brand-50 active:scale-95"
                  >
                    <span className="line-clamp-2 break-words">{item.ja}</span>
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          /* DEFENDER WAITING FOR ATTACKER TO PICK */
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <div className="w-full max-w-sm space-y-3 rounded-2xl border border-line bg-surface-muted/50 p-6">
              <Shield className="mx-auto h-10 w-10 text-brand-600" aria-hidden="true" />
              <h2 className="text-lg font-bold text-ink">
                {t("vocabBattle.arena.braceForImpact", "Stand By — Defense Deck")}
              </h2>
              <p className="text-sm text-ink-muted">
                {t("vocabBattle.arena.opponentChoosing", {
                  name: enemyName,
                  defaultValue: "{{name}} is choosing a vocabulary torpedo to fire at you.",
                })}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Victory / Defeat Summary Modal */}
      {isFinished && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm animate-fadeIn">
          <Card className="w-full max-w-lg max-h-[90dvh] flex flex-col overflow-hidden">
            <CardBody className="flex flex-col gap-5 overflow-y-auto p-6">
              <div className="text-center space-y-2">
                <div
                  className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${
                    didIWin
                      ? "bg-success-600/15 text-success-600"
                      : "bg-brand-50 text-brand-700"
                  }`}
                >
                  <Trophy className="h-7 w-7" aria-hidden="true" />
                </div>
                <h2 className="text-2xl font-black text-ink">
                  {didIWin
                    ? t("vocabBattle.summary.victory", "Victory!")
                    : t("vocabBattle.summary.defeat", "Ship Sunk — Good Duel!")}
                </h2>
                <p className="text-sm text-ink-muted">
                  {didIWin
                    ? t("vocabBattle.summary.victoryDesc", {
                        name: enemyName,
                        defaultValue: "You sank {{name}}'s battleship!",
                      })
                    : t("vocabBattle.summary.defeatDesc", {
                        name: enemyName,
                        defaultValue: "{{name}} sank your battleship. Ready for a rematch?",
                      })}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-xl border border-line bg-surface-muted/50 p-3">
                  <p className="text-xs text-ink-muted">
                    {t("vocabBattle.summary.hpLeft", "HP left")}
                  </p>
                  <p className="mt-0.5 text-xl font-bold text-ink">
                    {myHp}/{maxHp}
                  </p>
                </div>
                <div className="rounded-xl border border-line bg-surface-muted/50 p-3">
                  <p className="text-xs text-ink-muted">
                    {t("vocabBattle.summary.intercepts", "Intercepts")}
                  </p>
                  <p className="mt-0.5 text-xl font-bold text-brand-700">{myIntercepts}</p>
                </div>
                <div className="rounded-xl border border-line bg-surface-muted/50 p-3">
                  <p className="text-xs text-ink-muted">
                    {t("vocabBattle.summary.shotsFired", "Shots fired")}
                  </p>
                  <p className="mt-0.5 text-xl font-bold text-ink">{myShots}</p>
                </div>
              </div>

              {/* Missed Words Review */}
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-ink">
                  {t("vocabBattle.summary.missedReviewTitle", "Words You Missed This Round")}
                </h3>
                {myMissedWords.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-xl border border-success-600/30 bg-success-600/10 p-3 text-sm font-medium text-success-600">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {t("vocabBattle.summary.noMissed", "Clean defense — you didn't miss any words!")}
                    </span>
                  </div>
                ) : (
                  <div className="max-h-44 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                    {myMissedWords.map((mw, idx) => (
                      <div
                        key={`${mw.pairId}-${idx}`}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                      >
                        <span className="font-bold text-ink">{mw.ja}</span>
                        <span className="text-brand-700 font-medium">{mw.en}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Button
                  size="lg"
                  className="flex-1"
                  loading={creatingRematch}
                  onClick={requestRematch}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  {t("vocabBattle.summary.rematch", "Instant Rematch")}
                </Button>
                <Button
                  size="lg"
                  variant="secondary"
                  className="flex-1"
                  onClick={() => navigate("/student/vocab-battle")}
                >
                  {t("vocabBattle.arena.backToLobby", "Back to Lobby")}
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>
      )}

      <ConfirmModal
        isOpen={showLeaveConfirm}
        title={t("vocabBattle.arena.leaveConfirmTitle", "Leave battle?")}
        message={t(
          "vocabBattle.arena.leaveConfirmDesc",
          "Leaving now will end this battle for both players.",
        )}
        confirmText={t("vocabBattle.arena.leaveMatch", "Leave match")}
        cancelText={t("common.cancel")}
        confirmStyle="danger"
        onConfirm={handleConfirmLeave}
        onCancel={() => setShowLeaveConfirm(false)}
      />
    </div>
  );
}
