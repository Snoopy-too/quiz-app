import { memo, useEffect, useMemo, useRef, useState } from "react";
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
  Home,
  LogOut,
  Menu,
  RotateCcw,
  Shield,
  ShieldAlert,
  Swords,
  Trophy,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Badge, Button, Card, CardBody, Dialog, Spinner, useToast } from "../ui";
import ConfirmModal from "../common/ConfirmModal";
import type { PlayerRole } from "../../domain/vocabBattle/types";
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

const FlightCountdownText = memo(function FlightCountdownText({
  launchAtMs,
  durationMs,
  className,
}: {
  launchAtMs: number;
  durationMs: number;
  className?: string;
}) {
  const [remainingMs, setRemainingMs] = useState(() =>
    Math.max(0, durationMs - (performance.now() - launchAtMs)),
  );

  useEffect(() => {
    const tick = () => {
      setRemainingMs(Math.max(0, durationMs - (performance.now() - launchAtMs)));
    };
    tick();
    const intervalId = window.setInterval(tick, 100);
    return () => window.clearInterval(intervalId);
  }, [launchAtMs, durationMs]);

  return <span className={className}>{(remainingMs / 1000).toFixed(1)}s</span>;
});

const FlightProgressBar = memo(function FlightProgressBar({
  launchAtMs,
  durationMs,
  barClassName,
}: {
  launchAtMs: number;
  durationMs: number;
  barClassName: string;
}) {
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const update = () => {
      const el = barRef.current;
      if (!el) return;
      const remaining = Math.max(0, durationMs - (performance.now() - launchAtMs));
      const pct =
        durationMs > 0 ? Math.max(0, Math.min(100, (remaining / durationMs) * 100)) : 0;
      el.style.width = `${pct}%`;
    };
    update();
    const intervalId = window.setInterval(update, 100);
    return () => window.clearInterval(intervalId);
  }, [launchAtMs, durationMs]);

  return <div ref={barRef} className={barClassName} style={{ width: "100%" }} />;
});

const DudCooldownTimer = memo(function DudCooldownTimer({
  endsAtMs,
}: {
  endsAtMs: number;
}) {
  const { t } = useTranslation();
  const [remainingMs, setRemainingMs] = useState(() =>
    Math.max(0, endsAtMs - performance.now()),
  );

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setRemainingMs(Math.max(0, endsAtMs - performance.now()));
    }, 100);
    return () => window.clearInterval(intervalId);
  }, [endsAtMs]);

  return (
    <span className="text-warning-500">
      {t("vocabBattle.arena.dudCooldown", {
        sec: (remainingMs / 1000).toFixed(1),
        defaultValue: "Dud! Interceptor reloading ({{sec}}s)...",
      })}
    </span>
  );
});

const DudCooldownStatus = memo(function DudCooldownStatus({
  isDudLocked,
  dudCooldownEndsAtMs,
}: {
  isDudLocked: boolean;
  dudCooldownEndsAtMs: number | null;
}) {
  const { t } = useTranslation();

  if (isDudLocked && dudCooldownEndsAtMs) {
    return <DudCooldownTimer key={dudCooldownEndsAtMs} endsAtMs={dudCooldownEndsAtMs} />;
  }

  return (
    <span className="text-ink-muted">
      {t(
        "vocabBattle.arena.tapBeforeImpact",
        "Tap the correct translation before impact!",
      )}
    </span>
  );
});

export default function VocabBattleArena({ appState }: VocabBattleArenaProps) {
  const { matchId } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const toast = useToast();
  const userId = appState?.currentUser?.id;

  const [showBattleMenu, setShowBattleMenu] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [pendingLeaveDestination, setPendingLeaveDestination] = useState<
    "/student/vocab-battle" | "/student"
  >("/student/vocab-battle");

  const {
    match,
    battleState,
    myRole,
    loading,
    error,
    isOpponentOnline,
    flightTiming,
    dudCooldownEndsAtMs,
    isDudLocked,
    creatingRematch,
    restartOffer,
    partnerLeftName,
    isSinkingCinematic,
    activeDefensePairs,
    itemsById,
    fireTorpedo,
    submitDefenseChoice,
    requestRematch,
    requestMidGameRestart,
    cancelMidGameRestart,
    declineMidGameRestart,
    acceptMidGameRestart,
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

  const openLeaveConfirm = (destination: "/student/vocab-battle" | "/student") => {
    setPendingLeaveDestination(destination);
    setShowBattleMenu(false);
    setShowLeaveConfirm(true);
  };

  const handleConfirmLeave = async () => {
    setShowLeaveConfirm(false);
    await leaveMatch();
    navigate(pendingLeaveDestination);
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
            <div className="space-y-2.5">
              <Button className="w-full" onClick={() => navigate("/student/vocab-battle")}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                {t("vocabBattle.arena.backToLobby", "Back to Vocab Battle")}
              </Button>
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => navigate("/student")}
              >
                <Home className="h-4 w-4" aria-hidden="true" />
                {t("vocabBattle.arena.mainMenu", "Return to Main Menu")}
              </Button>
            </div>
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
              {partnerLeftName
                ? t("vocabBattle.arena.partnerLeftDesc", {
                    name: partnerLeftName,
                    defaultValue: "{{name}} left the battle.",
                  })
                : t("vocabBattle.arena.cancelledDesc", "A player left the battle.")}
            </p>
            <div className="space-y-2.5">
              <Button className="w-full" onClick={() => navigate("/student/vocab-battle")}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                {t("vocabBattle.arena.backToLobby", "Back to Vocab Battle")}
              </Button>
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => navigate("/student")}
              >
                <Home className="h-4 w-4" aria-hidden="true" />
                {t("vocabBattle.arena.mainMenu", "Return to Main Menu")}
              </Button>
            </div>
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

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={async () => {
                  setPendingLeaveDestination("/student/vocab-battle");
                  await leaveMatch();
                  navigate("/student/vocab-battle");
                }}
              >
                {t("common.cancel")}
              </Button>
              <Button
                variant="ghost"
                className="flex-1"
                onClick={async () => {
                  setPendingLeaveDestination("/student");
                  await leaveMatch();
                  navigate("/student");
                }}
              >
                <Home className="h-4 w-4" aria-hidden="true" />
                {t("vocabBattle.arena.mainMenu", "Return to Main Menu")}
              </Button>
            </div>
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
  const isFinished = battleState.phase === "finished";
  const isSinkingSequence = isFinished && isSinkingCinematic;
  const showResultsModal = isFinished && !isSinkingCinematic;
  const settledSunkRole: PlayerRole | null =
    showResultsModal && battleState.finishReason === "ship_sunk"
      ? battleState.hostHp <= 0
        ? "host"
        : battleState.guestHp <= 0
          ? "guest"
          : null
      : null;
  const isDraw = isFinished && battleState.winnerRole === null;
  const didIWin = battleState.winnerRole === myRole;
  const isAmmoDepleted =
    battleState.finishReason === "ammo_depleted" || (isFinished && myHp > 0 && enemyHp > 0);

  const myShots = myRole === "host" ? battleState.hostShotsFired : battleState.guestShotsFired;
  const myIntercepts = myRole === "host" ? battleState.hostIntercepts : battleState.guestIntercepts;
  const enemyIntercepts =
    myRole === "host" ? battleState.guestIntercepts : battleState.hostIntercepts;
  const myDuds = myRole === "host" ? battleState.hostDuds : battleState.guestDuds;
  const enemyDuds = myRole === "host" ? battleState.guestDuds : battleState.hostDuds;
  const wonByDudsTiebreak = isAmmoDepleted && didIWin && myHp === enemyHp && myDuds < enemyDuds;
  const lostByDudsTiebreak =
    isAmmoDepleted && !didIWin && !isDraw && myHp === enemyHp && enemyDuds < myDuds;
  const wonByInterceptTiebreak =
    isAmmoDepleted && didIWin && myHp === enemyHp && myDuds === enemyDuds;
  const lostByInterceptTiebreak =
    isAmmoDepleted && !didIWin && !isDraw && myHp === enemyHp && myDuds === enemyDuds;
  const wonByTiebreak = wonByDudsTiebreak || wonByInterceptTiebreak;
  const myMissedWords = battleState.missedWords.filter((m) => m.defenderRole === myRole);

  const myIsTeal = myRole === "host";
  const myHeartClass = myIsTeal ? "text-brand-300" : "text-danger-600";
  const myBarClass = myIsTeal ? "bg-brand-400" : "bg-danger-600";
  const enemyHeartClass = myIsTeal ? "text-danger-600" : "text-brand-300";
  const enemyBarClass = myIsTeal ? "bg-danger-600" : "bg-brand-400";

  const renderArmorBar = (hp: number, total: number, barClass: string) => {
    const safeTotal = Math.max(1, total);
    if (safeTotal <= 12) {
      return (
        <div className="mt-1.5 flex w-full gap-1" aria-hidden="true">
          {Array.from({ length: safeTotal }, (_, idx) => {
            const active = idx < hp;
            return (
              <span
                key={idx}
                className={`h-2 flex-1 rounded-sm transition-all duration-300 ${
                  active ? `${barClass} shadow-sm` : "bg-white/15"
                }`}
              />
            );
          })}
        </div>
      );
    }
    return (
      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/15">
        <div
          className={`h-full rounded-full ${barClass} transition-all duration-300`}
          style={{ width: `${(hp / safeTotal) * 100}%` }}
        />
      </div>
    );
  };

  const activeShot = battleState.activeShot;
  const activeLaunchAtMs = flightTiming?.launchAtMs ?? 0;
  const activeDurationMs = flightTiming?.durationMs ?? activeShot?.travelDurationMs ?? 0;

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
          settledSunkRole={settledSunkRole}
          registerSceneListener={registerSceneListener}
        />

        {/* Compact Top Battle HUD */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-2 p-2.5 sm:p-3">
          <div className="flex items-start justify-between gap-2">
            {/* My Ship HP */}
            <div className="pointer-events-auto min-w-0 flex-1 rounded-xl border border-white/20 bg-brand-900/80 px-3 py-2 text-white shadow-sm backdrop-blur-md">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${myBarClass} ring-2 ring-white/30`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{myName}</span>
                </span>
                <span className="inline-flex items-center gap-1 shrink-0 font-mono">
                  <Heart className={`h-3.5 w-3.5 ${myHeartClass}`} aria-hidden="true" />
                  {myHp}/{maxHp}
                </span>
              </div>
              {renderArmorBar(myHp, maxHp, myBarClass)}
            </div>

            {/* Menu & Connection Status Controls */}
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
                onClick={() => setShowBattleMenu(true)}
                aria-label={t("vocabBattle.menu.button", "Menu")}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/25 bg-brand-900/85 px-3 text-xs font-bold text-white shadow-sm backdrop-blur-md transition hover:bg-brand-800 active:scale-95"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
                <span>{t("vocabBattle.menu.button", "Menu")}</span>
              </button>
            </div>

            {/* Enemy Ship HP */}
            <div className="pointer-events-auto min-w-0 flex-1 rounded-xl border border-white/20 bg-brand-900/80 px-3 py-2 text-white shadow-sm backdrop-blur-md">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${enemyBarClass} ring-2 ring-white/30`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{enemyName}</span>
                </span>
                <span className="inline-flex items-center gap-1 shrink-0 font-mono">
                  <Heart className={`h-3.5 w-3.5 ${enemyHeartClass}`} aria-hidden="true" />
                  {enemyHp}/{maxHp}
                </span>
              </div>
              {renderArmorBar(enemyHp, maxHp, enemyBarClass)}
            </div>
          </div>

          {/* Turn & Streak Pill */}
          <div className="flex justify-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-brand-900/85 px-3.5 py-1 text-xs font-bold text-white shadow-sm backdrop-blur-md">
              {isSinkingSequence ? (
                didIWin ? (
                  <>
                    <Flame className="h-3.5 w-3.5 text-warning-500" aria-hidden="true" />
                    <span>
                      {t("vocabBattle.arena.enemyShipSinking", {
                        name: enemyName,
                        defaultValue: "{{name}}'s battleship is sinking!",
                      })}
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="h-3.5 w-3.5 text-danger-600" aria-hidden="true" />
                    <span>
                      {t("vocabBattle.arena.yourShipSinking", "Your battleship is going down!")}
                    </span>
                  </>
                )
              ) : isDefendingNow ? (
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

      {/* Interactive Word Deck Panel (Naval Command Deck) */}
      <div className="battle-deck-grid flex min-h-0 flex-1 flex-col border-t border-line md:landscape:border-l md:landscape:border-t-0">
        {/* Non-blocking Mutual Mid-Game Restart Banner */}
        {restartOffer && !isFinished && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-warning-500/40 bg-amber-50 px-4 py-2.5 text-xs sm:text-sm">
            {restartOffer.requesterRole === myRole ? (
              <>
                <span className="font-semibold text-amber-950">
                  {t("vocabBattle.restart.waitingForPartner", {
                    name: enemyName,
                    defaultValue: "Waiting for {{name}} to confirm restart...",
                  })}
                </span>
                <Button size="sm" variant="secondary" onClick={cancelMidGameRestart}>
                  {t("common.cancel")}
                </Button>
              </>
            ) : (
              <>
                <span className="font-semibold text-amber-950">
                  {t("vocabBattle.restart.partnerRequested", {
                    name: restartOffer.requesterName,
                    defaultValue: "{{name}} wants to restart the match.",
                  })}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="primary"
                    loading={creatingRematch}
                    onClick={acceptMidGameRestart}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("vocabBattle.restart.accept", "Accept Restart")}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={creatingRematch}
                    onClick={declineMidGameRestart}
                  >
                    {t("vocabBattle.restart.keepPlaying", "Keep Playing")}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        {isSinkingSequence ? (
          /* SINKING CINEMATIC CALLOUT */
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <div
              className={`w-full max-w-sm space-y-4 rounded-2xl border-2 bg-surface/95 p-6 shadow-card backdrop-blur-sm animate-fadeIn ${
                didIWin ? "border-brand-300" : "border-danger-600/40"
              }`}
            >
              <div
                className={`relative mx-auto flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 ${
                  didIWin
                    ? "border-brand-300 bg-brand-50"
                    : "border-danger-600/40 bg-danger-600/10"
                }`}
              >
                <div
                  className={`absolute inset-0 rounded-full ${
                    didIWin ? "battle-radar-sweep" : "battle-radar-sweep-danger"
                  }`}
                  aria-hidden="true"
                />
                <div className="relative z-10 flex h-9 w-9 items-center justify-center rounded-full bg-surface shadow-sm">
                  {didIWin ? (
                    <Flame className="h-5 w-5 text-warning-500" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="h-5 w-5 text-danger-600" aria-hidden="true" />
                  )}
                </div>
              </div>

              <Badge variant={didIWin ? "warning" : "danger"}>
                {didIWin
                  ? t("vocabBattle.arena.finalBlowBadge", "Direct Hit — Battleship Sunk!")
                  : t("vocabBattle.arena.hullBreachedBadge", "Hull Breached — Going Down!")}
              </Badge>

              <h2 className="text-lg font-bold text-ink">
                {didIWin
                  ? t("vocabBattle.arena.sinkingEnemyTitle", {
                      name: enemyName,
                      defaultValue: "{{name}}'s ship is going down!",
                    })
                  : t("vocabBattle.arena.sinkingSelfTitle", "Your battleship is sinking!")}
              </h2>

              {battleState.lastMissedPair && (
                <div className="rounded-xl border border-line bg-surface-muted/60 px-4 py-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    {t("vocabBattle.arena.decisiveWordLabel", "Decisive Word")}
                  </p>
                  <p className="mt-1 text-xl font-bold text-ink">
                    {battleState.lastMissedPair.ja}
                  </p>
                  <p className="text-sm font-semibold text-brand-700">
                    {battleState.lastMissedPair.en}
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : isDefendingNow && activeShot ? (
          /* DEFENSE DECK */
          <>
            <div className="border-b border-danger-600/25 bg-surface/90 px-4 py-3 backdrop-blur-sm">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-danger-600">
                    {t("vocabBattle.arena.defenseDeckLabel", "Defense Deck — Tap matching English!")}
                  </p>
                  <p className="truncate text-xl font-black text-ink sm:text-2xl">
                    {activeShot.ja}
                  </p>
                </div>
                <div className="shrink-0 rounded-lg border border-danger-600/30 bg-danger-600/10 px-2.5 py-1 text-right">
                  <FlightCountdownText
                    launchAtMs={activeLaunchAtMs}
                    durationMs={activeDurationMs}
                    className="font-mono text-lg font-bold text-danger-600"
                  />
                </div>
              </div>

              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                <FlightProgressBar
                  launchAtMs={activeLaunchAtMs}
                  durationMs={activeDurationMs}
                  barClassName="h-full bg-danger-600 transition-none"
                />
              </div>

              {/* Reserved status slot so cooldown never causes layout shift */}
              <div className="mt-1.5 h-5 text-xs font-semibold">
                <DudCooldownStatus
                  isDudLocked={isDudLocked}
                  dudCooldownEndsAtMs={dudCooldownEndsAtMs}
                />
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
                    className={`min-h-[56px] rounded-xl border-2 border-b-4 px-3 py-2.5 text-center text-sm sm:text-base font-bold transition-all ${
                      isDudLocked
                        ? "cursor-not-allowed border-line border-b-line bg-surface-muted text-ink-muted opacity-60"
                        : "border-brand-200 border-b-brand-300 bg-surface text-ink shadow-card hover:border-brand-500 hover:border-b-brand-600 hover:bg-brand-50 active:translate-y-[2px] active:border-b-2"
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
            <div className="w-full max-w-sm space-y-4 rounded-2xl border-2 border-brand-200 bg-surface/95 p-6 shadow-card backdrop-blur-sm">
              <div className="relative mx-auto flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-brand-300 bg-brand-50">
                <div className="battle-radar-sweep absolute inset-0 rounded-full" aria-hidden="true" />
                <div
                  className="absolute inset-2.5 rounded-full border border-dashed border-brand-400/60"
                  aria-hidden="true"
                />
                <div className="relative z-10 flex h-9 w-9 items-center justify-center rounded-full bg-surface shadow-sm">
                  <Crosshair className="h-5 w-5 text-brand-600" aria-hidden="true" />
                </div>
              </div>

              <Badge variant="brand">
                {t("vocabBattle.arena.torpedoInFlight", "Torpedo in flight!")}
              </Badge>
              <p className="text-2xl font-black text-ink">{activeShot.ja}</p>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-muted">
                <FlightProgressBar
                  launchAtMs={activeLaunchAtMs}
                  durationMs={activeDurationMs}
                  barClassName="h-full bg-brand-600 transition-none"
                />
              </div>
              <p className="font-mono text-sm font-semibold text-brand-800">
                <FlightCountdownText
                  launchAtMs={activeLaunchAtMs}
                  durationMs={activeDurationMs}
                />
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
            <div className="flex items-center justify-between gap-2 border-b border-line bg-surface/90 px-4 py-3 backdrop-blur-sm">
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
                    className="min-h-[52px] rounded-xl border-2 border-b-4 border-line border-b-brand-200 bg-surface px-3 py-2.5 text-center text-sm sm:text-base font-bold text-ink shadow-card transition-all hover:border-brand-500 hover:border-b-brand-600 hover:bg-brand-50 active:translate-y-[2px] active:border-b-2"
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
            <div className="w-full max-w-sm space-y-4 rounded-2xl border-2 border-brand-200/80 bg-surface/95 p-6 shadow-card backdrop-blur-sm">
              <div className="relative mx-auto flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-2 border-brand-200 bg-brand-50">
                <div className="battle-radar-sweep absolute inset-0 rounded-full" aria-hidden="true" />
                <div
                  className="absolute inset-3 rounded-full border border-dashed border-brand-400/60"
                  aria-hidden="true"
                />
                <div className="absolute inset-x-0 h-px bg-brand-300/40" aria-hidden="true" />
                <div className="absolute inset-y-0 w-px bg-brand-300/40" aria-hidden="true" />
                <div className="relative z-10 flex h-10 w-10 items-center justify-center rounded-full bg-surface shadow-sm">
                  <Shield className="h-5 w-5 text-brand-600" aria-hidden="true" />
                </div>
              </div>

              <div className="space-y-1.5">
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
          </div>
        )}
      </div>

      {/* Victory / Defeat Summary Modal */}
      {showResultsModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm animate-fadeIn">
          <Card className="w-full max-w-lg max-h-[90dvh] flex flex-col overflow-hidden animate-scaleIn">
            <CardBody className="flex flex-col gap-5 overflow-y-auto p-6">
              <div className="text-center space-y-2">
                <div
                  className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${
                    isDraw
                      ? "bg-warning-500/15 text-warning-500"
                      : didIWin
                        ? "bg-success-600/15 text-success-600"
                        : "bg-brand-50 text-brand-700"
                  }`}
                >
                  {isDraw ? (
                    <Swords className="h-7 w-7" aria-hidden="true" />
                  ) : (
                    <Trophy className="h-7 w-7" aria-hidden="true" />
                  )}
                </div>
                <h2 className="text-2xl font-black text-ink">
                  {isDraw
                    ? t("vocabBattle.summary.draw", "Draw — Even Match!")
                    : wonByTiebreak
                      ? t("vocabBattle.summary.victoryTiebreak", "Victory (Tie-Breaker)!")
                      : didIWin
                        ? t("vocabBattle.summary.victory", "Victory!")
                        : isAmmoDepleted
                          ? t("vocabBattle.summary.defeatAmmo", "Artillery Spent — Good Duel!")
                          : t("vocabBattle.summary.defeat", "Ship Sunk — Good Duel!")}
                </h2>
                <p className="text-sm text-ink-muted">
                  {isDraw
                    ? t("vocabBattle.summary.drawDesc", {
                        myHp,
                        myDuds,
                        myIntercepts,
                        defaultValue:
                          "Artillery spent — both ships finished tied at {{myHp}} HP, {{myDuds}} duds, and {{myIntercepts}} intercepts!",
                      })
                    : wonByDudsTiebreak
                      ? t("vocabBattle.summary.victoryAmmoDudsDesc", {
                          myHp,
                          myDuds,
                          enemyDuds,
                          defaultValue:
                            "Artillery spent at {{myHp}} HP each — you won the tie-breaker with fewer duds ({{myDuds}} vs {{enemyDuds}})!",
                        })
                      : lostByDudsTiebreak
                        ? t("vocabBattle.summary.defeatAmmoDudsDesc", {
                            name: enemyName,
                            myHp,
                            myDuds,
                            enemyDuds,
                            defaultValue:
                              "Artillery spent at {{myHp}} HP each — {{name}} won the tie-breaker with fewer duds ({{enemyDuds}} vs {{myDuds}}).",
                          })
                        : wonByInterceptTiebreak
                          ? t("vocabBattle.summary.victoryAmmoInterceptDesc", {
                              myHp,
                              myDuds,
                              myIntercepts,
                              enemyIntercepts,
                              defaultValue:
                                "Artillery spent at {{myHp}} HP and {{myDuds}} duds each — you won the tie-breaker with more intercepts ({{myIntercepts}} vs {{enemyIntercepts}})!",
                            })
                          : lostByInterceptTiebreak
                            ? t("vocabBattle.summary.defeatAmmoInterceptDesc", {
                                name: enemyName,
                                myHp,
                                myDuds,
                                myIntercepts,
                                enemyIntercepts,
                                defaultValue:
                                  "Artillery spent at {{myHp}} HP and {{myDuds}} duds each — {{name}} won the tie-breaker with more intercepts ({{enemyIntercepts}} vs {{myIntercepts}}).",
                              })
                            : isAmmoDepleted && didIWin
                              ? t("vocabBattle.summary.victoryAmmoHpDesc", {
                                  myHp,
                                  enemyHp,
                                  defaultValue:
                                    "Artillery spent — your ship finished with more HP ({{myHp}} vs {{enemyHp}})!",
                                })
                              : isAmmoDepleted
                                ? t("vocabBattle.summary.defeatAmmoHpDesc", {
                                    name: enemyName,
                                    myHp,
                                    enemyHp,
                                    defaultValue:
                                      "Artillery spent — {{name}} finished with more HP ({{enemyHp}} vs {{myHp}}).",
                                  })
                                : didIWin
                                  ? t("vocabBattle.summary.victoryDesc", {
                                      name: enemyName,
                                      defaultValue: "You sank {{name}}'s battleship!",
                                    })
                                  : t("vocabBattle.summary.defeatDesc", {
                                      name: enemyName,
                                      defaultValue:
                                        "{{name}} sank your battleship. Ready for a rematch?",
                                    })}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-center sm:grid-cols-4">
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
                    {t("vocabBattle.summary.duds", "Duds")}
                  </p>
                  <p className="mt-0.5 text-xl font-bold text-warning-500">{myDuds}</p>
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

              <div className="flex flex-col gap-2.5">
                <Button
                  size="lg"
                  className="w-full"
                  loading={creatingRematch}
                  onClick={requestRematch}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  {t("vocabBattle.summary.rematch", "Instant Rematch")}
                </Button>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <Button
                    size="lg"
                    variant="secondary"
                    onClick={() => navigate("/student/vocab-battle")}
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    {t("vocabBattle.arena.backToLobby", "Back to Vocab Battle")}
                  </Button>
                  <Button
                    size="lg"
                    variant="secondary"
                    onClick={() => navigate("/student")}
                  >
                    <Home className="h-4 w-4" aria-hidden="true" />
                    {t("vocabBattle.arena.mainMenu", "Return to Main Menu")}
                  </Button>
                </div>
              </div>
            </CardBody>
          </Card>
        </div>
      )}

      {/* Battle Options Menu Dialog */}
      <Dialog
        open={showBattleMenu}
        onClose={() => setShowBattleMenu(false)}
        title={t("vocabBattle.menu.title", "Battle Menu")}
        description={t(
          "vocabBattle.menu.subtitle",
          "Restart together with your partner or leave this match.",
        )}
        size="sm"
        footer={
          <Button variant="secondary" className="w-full" onClick={() => setShowBattleMenu(false)}>
            {t("vocabBattle.menu.resume", "Resume Battle")}
          </Button>
        }
      >
        <div className="space-y-3">
          {!isFinished && (
            <Button
              size="lg"
              variant="secondary"
              className="w-full justify-start"
              disabled={Boolean(restartOffer)}
              onClick={async () => {
                setShowBattleMenu(false);
                await requestMidGameRestart();
              }}
            >
              <RotateCcw className="h-4 w-4 text-brand-600" aria-hidden="true" />
              <span>
                {restartOffer
                  ? t("vocabBattle.restart.pendingLabel", "Restart request pending...")
                  : t("vocabBattle.menu.requestRestart", "Request Restart (Both Confirm)")}
              </span>
            </Button>
          )}
          <Button
            size="lg"
            variant="secondary"
            className="w-full justify-start"
            onClick={() => openLeaveConfirm("/student/vocab-battle")}
          >
            <LogOut className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            <span>{t("vocabBattle.menu.toLobby", "Vocab Battle Lobby")}</span>
          </Button>
          <Button
            size="lg"
            variant="secondary"
            className="w-full justify-start text-danger-600 hover:bg-red-50"
            onClick={() => openLeaveConfirm("/student")}
          >
            <Home className="h-4 w-4 text-danger-600" aria-hidden="true" />
            <span>{t("vocabBattle.arena.mainMenu", "Return to Main Menu")}</span>
          </Button>
        </div>
      </Dialog>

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
