import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "../supabaseClient";
import { BattleBroadcastEventSchema, type BattleBroadcastEvent } from "../schemas/vocabBattle";

export interface VocabBattleRealtimeClient {
  send: (event: BattleBroadcastEvent) => Promise<void>;
  unsubscribe: () => Promise<void>;
}

export interface SubscribeVocabBattleOptions {
  matchId: string;
  userId: string;
  onEvent: (event: BattleBroadcastEvent) => void;
  onPresenceChange: (onlineUserIds: string[]) => void;
  onStatusChange?: (status: string) => void;
}

export function subscribeVocabBattleChannel(
  options: SubscribeVocabBattleOptions,
): VocabBattleRealtimeClient {
  const channel: RealtimeChannel = supabase.channel(`vocab-battle:${options.matchId}`, {
    config: {
      broadcast: { ack: true, self: false },
      presence: { key: options.userId },
    },
  });

  const emitPresence = () => {
    const state = channel.presenceState();
    const onlineIds = Object.keys(state);
    options.onPresenceChange(onlineIds);
  };

  channel
    .on("broadcast", { event: "battle_event" }, (msg) => {
      const parsed = BattleBroadcastEventSchema.safeParse(msg?.payload);
      if (parsed.success) {
        options.onEvent(parsed.data);
      } else {
        console.warn("[VocabBattleRealtime] Ignored malformed broadcast payload");
      }
    })
    .on("presence", { event: "sync" }, emitPresence)
    .on("presence", { event: "join" }, emitPresence)
    .on("presence", { event: "leave" }, emitPresence)
    .subscribe(async (status) => {
      options.onStatusChange?.(status);
      if (status === "SUBSCRIBED") {
        try {
          await channel.track({
            userId: options.userId,
            onlineAt: new Date().toISOString(),
          });
        } catch (err) {
          console.warn("[VocabBattleRealtime] Presence track warning:", err);
        }
      }
    });

  return {
    send: async (event: BattleBroadcastEvent) => {
      const validated = BattleBroadcastEventSchema.parse(event);
      try {
        await channel.send({
          type: "broadcast",
          event: "battle_event",
          payload: validated,
        });
      } catch (err) {
        console.warn("[VocabBattleRealtime] Broadcast send error:", err);
      }
    },
    unsubscribe: async () => {
      try {
        await channel.untrack();
      } catch {
        // Ignore untrack error on teardown
      }
      await supabase.removeChannel(channel);
    },
  };
}
