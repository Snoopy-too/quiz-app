import type { ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook, act, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createAppQueryClient,
  createTestQueryClient,
  queryKeys,
} from "../infrastructure/queryClient";
import * as dashboardRepo from "../infrastructure/dashboardRepository";
import * as vocabRepo from "../infrastructure/vocabBattleRepository";
import { useTeacherDashboard } from "../hooks/useTeacherDashboard";
import { useStudentDashboard } from "../hooks/useStudentDashboard";
import { useVocabLists } from "../hooks/useVocabLists";

vi.mock("../infrastructure/dashboardRepository", () => ({
  fetchTeacherDashboardSummary: vi.fn(),
  fetchStudentDashboardSummary: vi.fn(),
}));

vi.mock("../infrastructure/vocabBattleRepository", () => ({
  fetchTeacherVocabLists: vi.fn(),
  fetchSchoolSharedVocabLists: vi.fn(),
  fetchTeacherBattleSettings: vi.fn(),
  upsertTeacherBattleSettings: vi.fn(),
  createVocabList: vi.fn(),
  updateVocabList: vi.fn(),
  deleteVocabList: vi.fn(),
  importSharedVocabList: vi.fn(),
}));

vi.mock("../infrastructure/vocabBattleRealtime", () => ({
  broadcastTeacherBattleSettingsChanged: vi.fn(),
}));

function makeWrapper(client = createTestQueryClient()) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

describe("TanStack Query v5 hooks & cache lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("caches useTeacherDashboard summary across remounts within staleTime (1 fetch for 2 mounts)", async () => {
    vi.mocked(dashboardRepo.fetchTeacherDashboardSummary).mockResolvedValue({
      totalQuizzes: 4,
      totalStudents: 28,
      approvedStudents: 26,
      pendingApprovals: 2,
      avgAccuracy7d: 84,
      liveSession: null,
      recentQuizzes: [],
      allQuizzes: [],
      dueAssignments: [],
    });

    const client = createAppQueryClient();
    const wrapper = makeWrapper(client);

    const first = renderHook(() => useTeacherDashboard("teacher-1"), { wrapper });
    await waitFor(() => {
      expect(first.result.current.loading).toBe(false);
    });
    expect(first.result.current.data?.totalQuizzes).toBe(4);
    expect(dashboardRepo.fetchTeacherDashboardSummary).toHaveBeenCalledTimes(1);

    first.unmount();

    const second = renderHook(() => useTeacherDashboard("teacher-1"), { wrapper });
    await waitFor(() => {
      expect(second.result.current.loading).toBe(false);
    });
    expect(second.result.current.data?.totalStudents).toBe(28);
    expect(dashboardRepo.fetchTeacherDashboardSummary).toHaveBeenCalledTimes(1);

    client.clear();
  });

  it("optimistically clears activeSession in cache via dismissActiveSession", async () => {
    vi.mocked(dashboardRepo.fetchStudentDashboardSummary).mockResolvedValue({
      pendingAssignmentsCount: 2,
      dueAssignments: [],
      recentResults: [],
      activeSession: {
        id: "sess-live",
        status: "waiting",
        pin: "123456",
        quizTitle: "Live Quiz",
        participantScore: 0,
      },
    });

    const client = createTestQueryClient();
    const wrapper = makeWrapper(client);
    const { result } = renderHook(() => useStudentDashboard("student-1", true), { wrapper });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.data?.activeSession?.id).toBe("sess-live");

    act(() => {
      result.current.dismissActiveSession();
    });

    await waitFor(() => {
      expect(result.current.data?.activeSession).toBeNull();
    });
    const cached = client.getQueryData<{ activeSession: unknown }>(
      queryKeys.studentDashboard("student-1"),
    );
    expect(cached?.activeSession).toBeNull();
  });

  it("loads useVocabLists via TanStack Query and updates cache on createList", async () => {
    const initialList = {
      id: "list-1",
      created_by: "teacher-1",
      school_id: "school-1",
      title: "Unit 1",
      description: null,
      items: [{ id: "1", ja: "こんにちは", en: "hello" }],
      item_count: 1,
      is_shared_school: false,
      source_list_id: null,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
      author_name: null,
    };

    const createdList = {
      ...initialList,
      id: "list-2",
      title: "Unit 2",
    };

    const baseSettings = {
      teacher_id: "teacher-1",
      active_vocab_list_id: "list-1",
      game_mode: "battleship" as const,
      torpedo_travel_seconds: 12,
      ship_health: 5,
      defense_option_count: 12,
      mode_options: {},
      updated_at: "2026-12-01T00:00:00Z",
    };

    vi.mocked(vocabRepo.fetchTeacherVocabLists).mockResolvedValue([initialList]);
    vi.mocked(vocabRepo.fetchSchoolSharedVocabLists).mockResolvedValue([]);
    vi.mocked(vocabRepo.fetchTeacherBattleSettings).mockResolvedValue(baseSettings);
    vi.mocked(vocabRepo.createVocabList).mockResolvedValue(createdList);

    const client = createTestQueryClient();
    const wrapper = makeWrapper(client);
    const { result } = renderHook(() => useVocabLists("teacher-1", "school-1"), { wrapper });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.myLists.map((l) => l.id)).toEqual(["list-1"]);
    expect(result.current.settings.active_vocab_list_id).toBe("list-1");

    await act(async () => {
      await result.current.createList({
        title: "Unit 2",
        description: "",
        items: [{ id: "1", ja: "こんにちは", en: "hello" }],
        is_shared_school: false,
      });
    });

    await waitFor(() => {
      expect(result.current.myLists.map((l) => l.id)).toEqual(["list-2", "list-1"]);
    });
  });

  it("clears all cached query entries when queryClient.clear() runs on sign-out", () => {
    const client = createAppQueryClient();
    client.setQueryData(queryKeys.adminUsers(), [{ id: "u1" }]);
    client.setQueryData(queryKeys.pendingAssignments("student-1"), 3);

    expect(client.getQueryData(queryKeys.adminUsers())).toEqual([{ id: "u1" }]);
    expect(client.getQueryData(queryKeys.pendingAssignments("student-1"))).toBe(3);

    client.clear();

    expect(client.getQueryData(queryKeys.adminUsers())).toBeUndefined();
    expect(client.getQueryData(queryKeys.pendingAssignments("student-1"))).toBeUndefined();
  });
});
