import type {
  ActiveTorpedoShot,
  BattleBroadcastEvent,
  BattleFinishReason,
  BattlePhase,
  BattleSettingsSnapshot,
  LiveBattleState,
  MissedWordRecord,
  PlayerRole,
  VocabListInput,
  VocabPair,
} from "../../schemas/vocabBattle";

export type {
  ActiveTorpedoShot,
  BattleBroadcastEvent,
  BattleFinishReason,
  BattlePhase,
  BattleSettingsSnapshot,
  LiveBattleState,
  MissedWordRecord,
  PlayerRole,
  VocabListInput,
  VocabPair,
};

export type StudyModeId = "battleship";

export interface StudyModeDefinition {
  id: StudyModeId;
  titleKey: string;
  descriptionKey: string;
  defaultTorpedoTravelSeconds: number;
  defaultShipHealth: number;
  defaultDefenseOptionCount: number;
  defenseOptionPresets: readonly number[];
}

export interface VocabListRecord {
  id: string;
  created_by: string;
  school_id: string | null;
  title: string;
  description: string | null;
  items: VocabPair[];
  item_count: number | null;
  is_shared_school: boolean;
  source_list_id: string | null;
  created_at: string;
  updated_at: string;
  author_name?: string | null;
}

export interface TeacherBattleSettingsRecord {
  teacher_id: string;
  active_vocab_list_id: string | null;
  game_mode: StudyModeId;
  torpedo_travel_seconds: number;
  ship_health: number;
  defense_option_count: number;
  mode_options: Record<string, unknown>;
  updated_at: string;
}

export interface VocabBattleMatchRecord {
  id: string;
  pin: string;
  teacher_id: string;
  school_id: string | null;
  vocab_list_id: string | null;
  vocab_list_title: string;
  game_mode: string;
  host_id: string;
  host_name: string;
  guest_id: string | null;
  guest_name: string | null;
  status: "waiting" | "active" | "completed" | "cancelled";
  settings_snapshot: BattleSettingsSnapshot;
  live_state: LiveBattleState | null;
  winner_id: string | null;
  host_hp_remaining: number | null;
  guest_hp_remaining: number | null;
  host_shots_fired: number;
  guest_shots_fired: number;
  host_intercepts: number;
  guest_intercepts: number;
  host_duds: number;
  guest_duds: number;
  total_turns: number;
  rematch_of_id: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

export interface VocabBattleMissedWordRow {
  id: string;
  match_id: string;
  teacher_id: string;
  vocab_list_id: string | null;
  defender_id: string;
  attacker_id: string;
  pair_id: string;
  ja_text: string;
  en_text: string;
  dud_attempts: number;
  created_at: string;
}

export type BattleSceneEffect =
  | { kind: "launch"; shotId: string; fromRole: PlayerRole; labelJa: string; durationMs: number }
  | { kind: "dud"; shotId: string; defenderRole: PlayerRole }
  | { kind: "intercept"; shotId: string; defenderRole: PlayerRole; progress: number }
  | { kind: "impact"; shotId: string; defenderRole: PlayerRole; sunk: boolean }
  | {
      kind: "reset";
      hostHp: number;
      guestHp: number;
      maxHp: number;
      instantSinkRole?: PlayerRole | null;
    };
