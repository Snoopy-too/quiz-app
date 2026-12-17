import { z } from "zod";

const noHTML = z.string().refine((val) => !/<\/?[a-zA-Z][^>]*>/g.test(val), {
  message: "HTML tags or scripts are not allowed.",
});

export const MAX_VOCAB_PAIRS_PER_LIST = 50;

export const VocabPairSchema = z.object({
  id: z.string().min(1).max(80),
  ja: noHTML
    .trim()
    .min(1, { message: "Japanese word is required." })
    .max(120, { message: "Japanese word cannot exceed 120 characters." }),
  en: noHTML
    .trim()
    .min(1, { message: "English translation is required." })
    .max(120, { message: "English translation cannot exceed 120 characters." }),
});

export type VocabPair = z.infer<typeof VocabPairSchema>;

export const VocabListInputSchema = z.object({
  title: noHTML
    .trim()
    .min(1, { message: "List title is required." })
    .max(200, { message: "List title cannot exceed 200 characters." }),
  description: noHTML
    .trim()
    .max(400, { message: "Description cannot exceed 400 characters." })
    .optional()
    .default(""),
  is_shared_school: z.boolean().default(false),
  items: z
    .array(VocabPairSchema)
    .min(1, { message: "Add at least 1 Japanese–English pair." })
    .max(MAX_VOCAB_PAIRS_PER_LIST, {
      message: `A list can contain at most ${MAX_VOCAB_PAIRS_PER_LIST} word pairs.`,
    }),
});

export type VocabListInput = z.infer<typeof VocabListInputSchema>;

export const DefenseOptionCountSchema = z
  .number()
  .int()
  .refine((val) => val === 0 || (val >= 4 && val <= 50), {
    message: "Defense choices must be All (0) or between 4 and 50.",
  });

export const TeacherBattleSettingsSchema = z.object({
  active_vocab_list_id: z.string().uuid().nullable(),
  game_mode: z.enum(["battleship"]).default("battleship"),
  torpedo_travel_seconds: z.number().int().min(4).max(45).default(12),
  ship_health: z.number().int().min(1).max(15).default(5),
  defense_option_count: DefenseOptionCountSchema.default(12),
});

export type TeacherBattleSettingsInput = z.infer<typeof TeacherBattleSettingsSchema>;

export const BattlePinSchema = z
  .string()
  .trim()
  .transform((s) => s.toUpperCase())
  .refine((s) => /^[A-HJ-NP-Z2-9]{4}$/.test(s), {
    message: "Enter a valid 4-character match code.",
  });

export const BattleSettingsSnapshotSchema = z.object({
  torpedoTravelSeconds: z.number().int().min(4).max(45),
  shipHealth: z.number().int().min(1).max(15),
  defenseOptionCount: DefenseOptionCountSchema.default(12),
  items: z.array(VocabPairSchema).min(1),
});

export type BattleSettingsSnapshot = z.infer<typeof BattleSettingsSnapshotSchema>;

export const PlayerRoleSchema = z.enum(["host", "guest"]);
export type PlayerRole = z.infer<typeof PlayerRoleSchema>;

export const BattlePhaseSchema = z.enum([
  "waiting",
  "attack_select",
  "torpedo_in_flight",
  "learning_pause",
  "finished",
]);
export type BattlePhase = z.infer<typeof BattlePhaseSchema>;

export const ActiveTorpedoShotSchema = z.object({
  shotId: z.string().min(1),
  pairId: z.string().min(1),
  ja: z.string().min(1),
  en: z.string().min(1),
  defenseOptionIds: z.array(z.string().min(1)).min(1),
  travelDurationMs: z.number().int().positive(),
  dudAttempts: z.number().int().nonnegative(),
  dudCooldownUntilMs: z.number().nonnegative(),
});

export type ActiveTorpedoShot = z.infer<typeof ActiveTorpedoShotSchema>;

export const MissedWordRecordSchema = z.object({
  pairId: z.string().min(1),
  ja: z.string().min(1),
  en: z.string().min(1),
  defenderRole: PlayerRoleSchema,
  attackerRole: PlayerRoleSchema,
  dudAttempts: z.number().int().nonnegative(),
});

export type MissedWordRecord = z.infer<typeof MissedWordRecordSchema>;

export const BattleFinishReasonSchema = z.enum(["ship_sunk", "ammo_depleted"]);
export type BattleFinishReason = z.infer<typeof BattleFinishReasonSchema>;

export const LiveBattleStateSchema = z.object({
  seq: z.number().int().nonnegative(),
  phase: BattlePhaseSchema,
  attackerRole: PlayerRoleSchema,
  attackerStreak: z.number().int().min(0).max(3),
  turnSwitchedByStreakCap: z.boolean().default(false),
  hostHp: z.number().int().nonnegative(),
  guestHp: z.number().int().nonnegative(),
  hostAmmoIds: z.array(z.string()),
  guestAmmoIds: z.array(z.string()),
  hostShotsFired: z.number().int().nonnegative(),
  guestShotsFired: z.number().int().nonnegative(),
  hostIntercepts: z.number().int().nonnegative(),
  guestIntercepts: z.number().int().nonnegative(),
  hostDuds: z.number().int().nonnegative().default(0),
  guestDuds: z.number().int().nonnegative().default(0),
  totalTurns: z.number().int().nonnegative(),
  activeShot: ActiveTorpedoShotSchema.nullable(),
  lastMissedPair: MissedWordRecordSchema.nullable(),
  missedWords: z.array(MissedWordRecordSchema),
  winnerRole: PlayerRoleSchema.nullable(),
  finishReason: BattleFinishReasonSchema.nullable().optional().default(null),
});

export type LiveBattleState = z.infer<typeof LiveBattleStateSchema>;

export const BattleBroadcastEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("player_joined"),
    matchId: z.string().uuid(),
    guestId: z.string().uuid(),
    guestName: z.string(),
  }),
  z.object({
    type: z.literal("torpedo_launched"),
    seq: z.number().int().positive(),
    shotId: z.string().min(1),
    pairId: z.string().min(1),
    defenseOptionIds: z.array(z.string().min(1)).min(1),
    attackerRole: PlayerRoleSchema,
    travelDurationMs: z.number().int().positive(),
  }),
  z.object({
    type: z.literal("dud_fired"),
    seq: z.number().int().positive(),
    shotId: z.string().min(1),
    wrongPairId: z.string().min(1),
    cooldownMs: z.number().int().positive(),
  }),
  z.object({
    type: z.literal("intercept_success"),
    seq: z.number().int().positive(),
    shotId: z.string().min(1),
    pairId: z.string().min(1),
    elapsedMs: z.number().nonnegative(),
    dudAttempts: z.number().int().nonnegative().optional(),
  }),
  z.object({
    type: z.literal("torpedo_impact"),
    seq: z.number().int().positive(),
    shotId: z.string().min(1),
    pairId: z.string().min(1),
    dudAttempts: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal("learning_pause_done"),
    seq: z.number().int().positive(),
  }),
  z.object({
    type: z.literal("rematch_created"),
    previousMatchId: z.string().uuid(),
    nextMatchId: z.string().uuid(),
  }),
  z.object({
    type: z.literal("restart_requested"),
    requesterRole: PlayerRoleSchema,
    requesterName: z.string(),
  }),
  z.object({
    type: z.literal("restart_declined"),
    responderRole: PlayerRoleSchema,
  }),
  z.object({
    type: z.literal("restart_cancelled"),
    requesterRole: PlayerRoleSchema,
  }),
  z.object({
    type: z.literal("match_ended"),
    leaverRole: PlayerRoleSchema,
    leaverName: z.string(),
  }),
  z.object({
    type: z.literal("sync_request"),
    requesterRole: PlayerRoleSchema,
  }),
  z.object({
    type: z.literal("sync_state"),
    state: LiveBattleStateSchema,
    shotElapsedMs: z.number().nonnegative().nullable(),
    senderRole: PlayerRoleSchema.optional(),
  }),
]);

export type BattleBroadcastEvent = z.infer<typeof BattleBroadcastEventSchema>;

export const SortDirectionSchema = z.enum(["asc", "desc"]);
export type SortDirection = z.infer<typeof SortDirectionSchema>;

export const StudentBattleSortKeySchema = z.enum([
  "studentName",
  "matchesPlayed",
  "wins",
  "losses",
  "draws",
  "winRatePct",
  "intercepts",
  "duds",
  "missedCount",
]);
export type StudentBattleSortKey = z.infer<typeof StudentBattleSortKeySchema>;

export const MissedWordSortKeySchema = z.enum([
  "jaText",
  "enText",
  "missCount",
  "totalDudAttempts",
]);
export type MissedWordSortKey = z.infer<typeof MissedWordSortKeySchema>;

export const MatchmakingTimeframeSchema = z.enum(["all", "today", "7d", "30d"]);
export type MatchmakingTimeframe = z.infer<typeof MatchmakingTimeframeSchema>;

export const MatchmakingOptionsSchema = z.object({
  avoidRepeats: z.boolean().default(true),
  timeframe: MatchmakingTimeframeSchema.default("all"),
  shuffleSeed: z.number().int().nonnegative().default(0),
  includedStudentIds: z.array(z.string().min(1)).optional(),
});
export type MatchmakingOptionsInput = z.input<typeof MatchmakingOptionsSchema>;
export type MatchmakingOptions = z.infer<typeof MatchmakingOptionsSchema>;
