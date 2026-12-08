import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "../i18n";
import i18n from "../i18n";
import VocabBattleReportsPanel from "../components/teachers/reports/VocabBattleReportsPanel";
import { ToastProvider } from "../components/ui";
import { buildVocabBattleReportView } from "../domain/vocabBattle/analytics";
import type {
  VocabBattleMatchRecord,
  VocabBattleMissedWordRow,
} from "../domain/vocabBattle/types";
import * as vocabBattleRepo from "../infrastructure/vocabBattleRepository";

vi.mock("../infrastructure/vocabBattleRepository", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../infrastructure/vocabBattleRepository")>();
  return {
    ...actual,
    fetchTeacherVocabBattleReport: vi.fn(),
  };
});

function makeMatch(
  id: string,
  listId: string,
  listTitle: string,
  hostId: string,
  hostName: string,
  guestId: string,
  guestName: string,
  winnerId: string | null,
  hostHp: number,
  guestHp: number,
  hostIntercepts: number,
  guestIntercepts: number,
  completedAt: string,
): VocabBattleMatchRecord {
  return {
    id,
    pin: "WXYZ",
    teacher_id: "teacher-1",
    school_id: "school-1",
    vocab_list_id: listId,
    vocab_list_title: listTitle,
    game_mode: "battleship",
    host_id: hostId,
    host_name: hostName,
    guest_id: guestId,
    guest_name: guestName,
    status: "completed",
    settings_snapshot: {
      torpedoTravelSeconds: 12,
      shipHealth: 5,
      defenseOptionCount: 12,
      items: [{ id: "p-1", ja: "肝炎", en: "hepatitis" }],
    },
    live_state: null,
    winner_id: winnerId,
    host_hp_remaining: hostHp,
    guest_hp_remaining: guestHp,
    host_shots_fired: 10,
    guest_shots_fired: 10,
    host_intercepts: hostIntercepts,
    guest_intercepts: guestIntercepts,
    host_duds: 1,
    guest_duds: 2,
    total_turns: 20,
    rematch_of_id: null,
    created_at: completedAt,
    started_at: completedAt,
    completed_at: completedAt,
  };
}

function makeMissed(
  id: string,
  matchId: string,
  listId: string,
  defenderId: string,
  attackerId: string,
  ja: string,
  en: string,
  duds: number,
): VocabBattleMissedWordRow {
  return {
    id,
    match_id: matchId,
    teacher_id: "teacher-1",
    vocab_list_id: listId,
    defender_id: defenderId,
    attacker_id: attackerId,
    pair_id: `pair-${ja}`,
    ja_text: ja,
    en_text: en,
    dud_attempts: duds,
    created_at: "2026-12-08T10:04:00.000Z",
  };
}

function renderPanel() {
  return render(
    <ToastProvider>
      <VocabBattleReportsPanel teacherId="teacher-1" />
    </ToastProvider>,
  );
}

describe("VocabBattleReportsPanel", () => {
  const matches: VocabBattleMatchRecord[] = [
    // List 1: Organs (4 students, multiple matches)
    makeMatch(
      "m-1",
      "list-organs",
      "Chapter 4 Organs",
      "s-alice",
      "Alice",
      "s-bob",
      "Bob",
      "s-alice",
      5,
      0,
      14,
      3,
      "2026-12-08T10:00:00.000Z",
    ),
    makeMatch(
      "m-2",
      "list-organs",
      "Chapter 4 Organs",
      "s-carol",
      "Carol",
      "s-dave",
      "Dave",
      "s-carol",
      4,
      0,
      13,
      4,
      "2026-12-08T10:05:00.000Z",
    ),
    makeMatch(
      "m-3",
      "list-organs",
      "Chapter 4 Organs",
      "s-alice",
      "Alice",
      "s-bob",
      "Bob",
      null, // Draw!
      3,
      3,
      10,
      9,
      "2026-12-08T10:15:00.000Z",
    ),
    // List 2: Diseases
    makeMatch(
      "m-4",
      "list-diseases",
      "Chapter 4 Diseases",
      "s-bob",
      "Bob",
      "s-dave",
      "Dave",
      "s-bob",
      4,
      0,
      11,
      5,
      "2026-12-07T10:00:00.000Z",
    ),
  ];

  const missedWords: VocabBattleMissedWordRow[] = [
    makeMissed("mw-1", "m-1", "list-organs", "s-bob", "s-alice", "心臓", "heart", 2),
    makeMissed("mw-2", "m-1", "list-organs", "s-bob", "s-alice", "心臓", "heart", 1),
    makeMissed("mw-3", "m-2", "list-organs", "s-dave", "s-carol", "肝臓", "liver", 5),
    makeMissed("mw-4", "m-4", "list-diseases", "s-dave", "s-bob", "肺炎", "pneumonia", 3),
  ];

  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage("en");
    const view = buildVocabBattleReportView(matches, missedWords, "all");
    vi.mocked(vocabBattleRepo.fetchTeacherVocabBattleReport).mockResolvedValue({
      matches: view.matches,
      missedWords: view.missedWords,
      topMissedWords: view.topMissedWords,
      studentStats: view.studentStats,
      summary: view.summary,
    });
  });

  it("displays Losses, Win %, and Draws columns and sorts Student and Missed Words tables", async () => {
    renderPanel();

    await waitFor(() => {
      expect(screen.getByText("Student Battle Performance")).toBeInTheDocument();
    });

    const tables = screen.getAllByRole("table");
    const missedTable = tables[0];
    const studentTable = tables[1];

    // Student table exposes Wins, Losses, Draws, Win %
    expect(within(studentTable).getByRole("button", { name: "Wins" })).toBeInTheDocument();
    expect(within(studentTable).getByRole("button", { name: "Losses" })).toBeInTheDocument();
    expect(within(studentTable).getByRole("button", { name: "Draws" })).toBeInTheDocument();
    expect(within(studentTable).getByRole("button", { name: "Win %" })).toBeInTheDocument();

    // Sort student table by Student ascending
    const studentBtn = within(studentTable).getByRole("button", { name: "Student" });
    fireEvent.click(studentBtn);
    expect(studentBtn.closest("th")).toHaveAttribute("aria-sort", "ascending");

    let studentRows = within(studentTable).getAllByRole("row").slice(1);
    expect(studentRows.map((r) => within(r).getAllByRole("cell")[0].textContent)).toEqual([
      "Alice",
      "Bob",
      "Carol",
      "Dave",
    ]);

    // Sort by Losses descending (Dave has 2 losses, Bob has 1, Alice & Carol have 0)
    const lossesBtn = within(studentTable).getByRole("button", { name: "Losses" });
    fireEvent.click(lossesBtn);
    expect(lossesBtn.closest("th")).toHaveAttribute("aria-sort", "descending");
    studentRows = within(studentTable).getAllByRole("row").slice(1);
    expect(within(studentRows[0]).getAllByRole("cell")[0].textContent).toBe("Dave");

    // Click Losses again -> ascending (0 losses first)
    fireEvent.click(lossesBtn);
    expect(lossesBtn.closest("th")).toHaveAttribute("aria-sort", "ascending");
    studentRows = within(studentTable).getAllByRole("row").slice(1);
    expect(["Alice", "Carol"]).toContain(within(studentRows[0]).getAllByRole("cell")[0].textContent);

    // Sort Missed Words table by English ascending
    const englishBtn = within(missedTable).getByRole("button", { name: "English" });
    fireEvent.click(englishBtn);
    expect(englishBtn.closest("th")).toHaveAttribute("aria-sort", "ascending");
    const missedRows = within(missedTable).getAllByRole("row").slice(1);
    expect(missedRows.map((r) => within(r).getAllByRole("cell")[1].textContent)).toEqual([
      "heart",
      "liver",
      "pneumonia",
    ]);
  });

  it("scopes KPIs, missed words, student records, and recent matches when filtering by vocab list", async () => {
    renderPanel();

    await waitFor(() => {
      expect(screen.getByLabelText("Filter by vocab list")).toBeInTheDocument();
    });

    const listSelect = screen.getByLabelText("Filter by vocab list");
    fireEvent.change(listSelect, { target: { value: "list-diseases" } });

    const tables = screen.getAllByRole("table");
    const missedTable = tables[0];
    const studentTable = tables[1];

    // Only pneumonia missed in list-diseases
    expect(within(missedTable).getByText("pneumonia")).toBeInTheDocument();
    expect(within(missedTable).queryByText("heart")).not.toBeInTheDocument();

    // Only Bob and Dave played in list-diseases; Draws column hidden since 0 draws in this list
    expect(within(studentTable).getByText("Bob")).toBeInTheDocument();
    expect(within(studentTable).getByText("Dave")).toBeInTheDocument();
    expect(within(studentTable).queryByText("Alice")).not.toBeInTheDocument();
    expect(within(studentTable).queryByRole("button", { name: "Draws" })).not.toBeInTheDocument();

    // Recent Matches also scoped to list-diseases
    expect(screen.getByText("Bob vs Dave")).toBeInTheDocument();
    expect(screen.queryByText("Alice vs Bob")).not.toBeInTheDocument();
  });

  it("opens MatchmakingDialog for the selected vocab list, toggles options, excludes absent students, and shuffles", async () => {
    renderPanel();

    await waitFor(() => {
      expect(screen.getByLabelText("Filter by vocab list")).toBeInTheDocument();
    });

    // Scope report to Chapter 4 Organs first
    fireEvent.change(screen.getByLabelText("Filter by vocab list"), {
      target: { value: "list-organs" },
    });

    // Click Recommend Matchups
    const recommendButtons = screen.getAllByRole("button", { name: /Recommend Matchups/i });
    fireEvent.click(recommendButtons[0]);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Balanced Matchmaking Recommendations")).toBeInTheDocument();

    // Pre-targeted to list-organs
    const modalListSelect = within(dialog).getByLabelText("Vocabulary list") as HTMLSelectElement;
    expect(modalListSelect.value).toBe("list-organs");

    // 4 students -> 2 pairs, breaking up Alice vs Bob & Carol vs Dave into Alice vs Carol + Bob vs Dave
    expect(within(dialog).getByText("2 pairs")).toBeInTheDocument();
    expect(within(dialog).getByText("2/2 new matchups")).toBeInTheDocument();

    // Toggle Avoid repeat opponents off
    const avoidCheckbox = within(dialog).getByLabelText("Avoid repeat opponents");
    expect(avoidCheckbox).toBeChecked();
    fireEvent.click(avoidCheckbox);
    expect(avoidCheckbox).not.toBeChecked();

    // Expand Participating students and mark Bob absent -> 3 students -> 1 pair + trio callout
    fireEvent.click(within(dialog).getByRole("button", { name: /Participating students/i }));
    const bobCheckbox = within(dialog).getByLabelText(/Bob/);
    fireEvent.click(bobCheckbox);
    expect(within(dialog).getByText("1 pairs")).toBeInTheDocument();
    expect(within(dialog).getByText(/Odd number of students/i)).toBeInTheDocument();

    // Re-include Bob and click Shuffle alternatives
    fireEvent.click(bobCheckbox);
    expect(within(dialog).getByText("2 pairs")).toBeInTheDocument();
    const shuffleBtn = within(dialog).getByRole("button", { name: /Shuffle alternatives/i });
    expect(shuffleBtn).not.toBeDisabled();
    fireEvent.click(shuffleBtn);
    expect(within(dialog).getByText("2 pairs")).toBeInTheDocument();

    // Copy matchups copies formatted plain text and shows toast
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /Copy matchups/i }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(1);
    });
    expect(writeTextMock.mock.calls[0][0]).toContain("Chapter 4 Organs");
    expect(screen.getByRole("status")).toHaveTextContent("Matchups copied to clipboard!");
  });
});
