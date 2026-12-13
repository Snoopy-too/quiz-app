import { memo, useEffect, useRef, useState } from "react";
import type { BattleSceneEffect, PlayerRole } from "../../../domain/vocabBattle/types";
import { BattleSceneController } from "./BattleSceneController";

export interface BattleCanvas3DProps {
  myRole: PlayerRole;
  hostHp: number;
  guestHp: number;
  maxHp: number;
  activeTorpedoJa: string | null;
  isIncomingToMe: boolean;
  settledSunkRole?: PlayerRole | null;
  registerSceneListener: (listener: ((effect: BattleSceneEffect) => void) | null) => void;
}

const BattleCanvas3D = memo(function BattleCanvas3D({
  myRole,
  hostHp,
  guestHp,
  maxHp,
  activeTorpedoJa,
  isIncomingToMe,
  settledSunkRole,
  registerSceneListener,
}: BattleCanvas3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const labelRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<BattleSceneController | null>(null);
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const controller = new BattleSceneController({
      container,
      myRole,
      onContextLost: () => setContextLost(true),
      onContextRestored: () => setContextLost(false),
      onProjectionUpdate: (proj) => {
        const el = labelRef.current;
        if (!el) return;
        if (!proj.visible) {
          el.style.opacity = "0";
          return;
        }
        el.style.opacity = "1";
        el.style.transform = `translate3d(${proj.x}px, ${proj.y}px, 0) translate(-50%, -120%)`;
        if (progressBarRef.current) {
          progressBarRef.current.style.width = `${proj.remainingPct}%`;
        }
      },
    });

    controllerRef.current = controller;
    registerSceneListener((effect) => {
      controller.applyEffect(effect);
    });

    return () => {
      registerSceneListener(null);
      controller.dispose();
      controllerRef.current = null;
    };
  }, [myRole, registerSceneListener]);

  useEffect(() => {
    controllerRef.current?.syncDamage(hostHp, guestHp, maxHp);
  }, [hostHp, guestHp, maxHp]);

  useEffect(() => {
    if (settledSunkRole) {
      controllerRef.current?.settleSunkShip(settledSunkRole);
    }
  }, [settledSunkRole]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-brand-900">
      <div ref={containerRef} className="h-full w-full" />

      {/* Crisp Retina HTML/CSS floating torpedo word badge */}
      {activeTorpedoJa && (
        <div
          ref={labelRef}
          className="pointer-events-none absolute left-0 top-0 z-10 will-change-transform transition-opacity duration-75"
          style={{ opacity: 0 }}
        >
          <div className="relative flex flex-col items-center">
            <div
              className={`min-w-[128px] max-w-[240px] rounded-xl border-2 px-3.5 py-2 text-center shadow-pop backdrop-blur-md ${
                isIncomingToMe
                  ? "border-danger-600 bg-surface/95 text-ink ring-2 ring-danger-600/30"
                  : "border-brand-400 bg-surface/95 text-ink ring-2 ring-brand-400/25"
              }`}
            >
              <p className="truncate font-bold text-base sm:text-lg leading-tight">
                {activeTorpedoJa}
              </p>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                <div
                  ref={progressBarRef}
                  className={`h-full transition-none ${
                    isIncomingToMe ? "bg-danger-600" : "bg-brand-600"
                  }`}
                  style={{ width: "100%" }}
                />
              </div>
            </div>
            {/* Pointer caret anchored toward torpedo */}
            <div
              className={`-mt-1 h-2.5 w-2.5 rotate-45 border-b-2 border-r-2 bg-surface ${
                isIncomingToMe ? "border-danger-600" : "border-brand-400"
              }`}
            />
          </div>
        </div>
      )}

      {contextLost && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-brand-900/90 p-6 text-center text-white">
          <div className="max-w-sm space-y-2 rounded-xl border border-white/20 bg-brand-800/90 p-5">
            <p className="font-semibold">3D graphics paused</p>
            <p className="text-xs text-white/80">
              Your iPad paused WebGL rendering. Tap reload if the ocean view stays blank.
            </p>
          </div>
        </div>
      )}
    </div>
  );
});

export default BattleCanvas3D;
