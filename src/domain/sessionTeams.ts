export interface SessionTeamUser {
  name?: string | null;
  avatar_url?: string | null;
}

export interface SessionTeamInfo {
  id?: string | null;
  name?: string | null;
  team_name?: string | null;
  is_shared_device?: boolean | null;
}

export interface SessionTeamRosterMember {
  team_id?: string | null;
  student_id?: string | null;
  users?: {
    name?: string | null;
  } | null;
}

export interface SessionParticipantWithTeam {
  id: string;
  session_id?: string | null;
  user_id?: string | null;
  team_id?: string | null;
  is_team_entry?: boolean | null;
  player_name?: string | null;
  team_name?: string | null;
  score?: number | null;
  current_streak?: number | null;
  max_streak?: number | null;
  streak_bonus_points?: number | null;
  joined_at?: string | null;
  users?: SessionTeamUser | null;
  teams?: SessionTeamInfo | null;
  teamMembers?: SessionTeamRosterMember[];
}

export interface TeamSessionSettings {
  team_scoring_mode?: string | null;
}

export interface GroupedTeam {
  name: string;
  members: SessionParticipantWithTeam[];
  rosterNames: string[];
  score: number;
  totalScore: number;
  memberCount: number;
  scoringMode: string;
}

export interface LiveAnswerSummary {
  id?: string;
  participant_id?: string | null;
  question_id?: string | null;
  points_earned?: number | null;
  is_correct?: boolean | null;
}

/**
 * Groups team participants into leaderboard teams, handling shared-device
 * score deduplication and `combined` vs `average` scoring modes, sorted by score descending.
 */
export function buildGroupedTeams(
  participantsList: readonly SessionParticipantWithTeam[] | null | undefined,
  currentSession: TeamSessionSettings | null | undefined,
): GroupedTeam[] {
  const teamMap = new Map<string, { name: string; members: SessionParticipantWithTeam[] }>();

  for (const participant of participantsList || []) {
    if (participant.is_team_entry === true && participant.team_id) {
      const teamName = participant.teams?.name || participant.teams?.team_name || "Unknown Team";
      const teamKey = participant.team_id || teamName;
      let entry = teamMap.get(teamKey);
      if (!entry) {
        entry = { name: teamName, members: [] };
        teamMap.set(teamKey, entry);
      }
      entry.members.push(participant);
    }
  }

  const scoringMode = currentSession?.team_scoring_mode || "combined";

  return Array.from(teamMap.values())
    .map(({ name, members }) => {
      const isSharedDeviceTeam = members.some((m) => m.teams?.is_shared_device === true);
      const rosterMembers = members.find(
        (m) => Array.isArray(m.teamMembers) && m.teamMembers.length > 0,
      )?.teamMembers;
      const rosterNames = rosterMembers
        ? rosterMembers.map((tm) => tm.users?.name || "Student")
        : members.map((m) => m.users?.name || m.player_name || "Student");

      const memberCount =
        isSharedDeviceTeam && rosterMembers
          ? Math.max(members.length, rosterMembers.length)
          : members.length;

      // Shared-device teams replicate the single team score to every teammate row at endQuiz();
      // take the team's score once instead of multiplying by member count.
      const totalScore = isSharedDeviceTeam
        ? Math.max(0, ...members.map((m) => m.score || 0))
        : members.reduce((sum, m) => sum + (m.score || 0), 0);

      const displayScore = isSharedDeviceTeam
        ? totalScore
        : scoringMode === "average" && memberCount > 0
          ? Math.round(totalScore / memberCount)
          : totalScore;

      return {
        name,
        members,
        rosterNames,
        score: displayScore,
        totalScore,
        memberCount,
        scoringMode,
      };
    })
    .sort((a, b) => b.score - a.score);
}

/**
 * Returns a new Fisher-Yates shuffled copy of the input array.
 */
export function shuffleArray<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Sorts participants in descending score order without mutating the source array.
 */
export function sortParticipantsByScore<T extends { score?: number | null }>(
  participants: readonly T[],
): T[] {
  return [...participants].sort((a, b) => (b.score || 0) - (a.score || 0));
}

/**
 * Returns true when every participant in the list has at least one answer in `liveAnswers`.
 */
export function haveAllParticipantsAnswered(
  participants: readonly { id: string }[],
  liveAnswers: readonly LiveAnswerSummary[],
): boolean {
  if (participants.length === 0) return false;
  const answeredIds = new Set(liveAnswers.map((answer) => answer.participant_id).filter(Boolean));
  return participants.every((participant) => answeredIds.has(participant.id));
}

/**
 * Races a promise-like operation against a timeout, clearing the timer upon settlement.
 */
export function withTimeout<T>(promise: PromiseLike<T>, ms = 8000): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(
      () => reject(new Error("Network request timed out. Please check your internet connection.")),
      ms,
    );
  });

  return Promise.race([Promise.resolve(promise), timeoutPromise]).finally(() => {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  });
}

/**
 * Retries an async operation with linear backoff on transient failures.
 */
export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  { attempts = 3, baseDelayMs = 1000 }: { attempts?: number; baseDelayMs?: number } = {},
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < attempts) {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(
          `[TeacherControl] Attempt ${attempt}/${attempts} failed, retrying in ${baseDelayMs * attempt}ms:`,
          message,
        );
        await new Promise((resolve) => setTimeout(resolve, baseDelayMs * attempt));
      }
    }
  }
  throw lastError;
}
