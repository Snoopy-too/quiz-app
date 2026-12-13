import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";

const mockSupabase = vi.hoisted(() => ({
  from: vi.fn(),
  channel: vi.fn(),
  removeChannel: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("../supabaseClient", () => ({
  supabase: mockSupabase,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key) => key,
  }),
}));

import useManageStudents from "../hooks/useManageStudents";

function setupStudentsMocks(initialStudents, participations = []) {
  let studentsStore = initialStudents.map((s) => ({ ...s }));
  const registeredHandlers = [];
  const orFilters = [];
  const updateCalls = [];

  const channelMock = {
    on: vi.fn((event, filter, callback) => {
      registeredHandlers.push({ event, filter, callback });
      return channelMock;
    }),
    subscribe: vi.fn((cb) => {
      cb?.("SUBSCRIBED");
      return channelMock;
    }),
  };

  mockSupabase.channel.mockReturnValue(channelMock);
  mockSupabase.removeChannel.mockImplementation(() => {});

  mockSupabase.from.mockImplementation((table) => {
    if (table === "users") {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            or: vi.fn((orFilter) => {
              orFilters.push(orFilter);
              return {
                order: vi.fn(() => Promise.resolve({ data: studentsStore, error: null })),
              };
            }),
          })),
        })),
        update: vi.fn((payload) => {
          updateCalls.push(payload);
          return {
            eq: vi.fn((col, val) => ({
              select: vi.fn(() => {
                let updatedRows = [];
                studentsStore = studentsStore.map((row) => {
                  if (row[col] === val) {
                    const next = { ...row, ...payload };
                    updatedRows.push(next);
                    return next;
                  }
                  return row;
                });
                return Promise.resolve({ data: updatedRows, error: null });
              }),
            })),
          };
        }),
      };
    }

    if (table === "session_participants") {
      return {
        select: vi.fn(() => ({
          in: vi.fn(() => Promise.resolve({ data: participations, error: null })),
        })),
      };
    }

    return {
      select: vi.fn(() => Promise.resolve({ data: [], error: null })),
    };
  });

  return {
    channelMock,
    registeredHandlers,
    orFilters,
    updateCalls,
  };
}

describe("useManageStudents", () => {
  const appState = {
    currentUser: {
      id: "teacher-1",
      school_id: "school-1",
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("fetches linked and unlinked same-school students and computes pendingStudents cleanly", async () => {
    const initialStudents = [
      {
        id: "s1",
        name: "Alice",
        role: "student",
        teacher_id: "teacher-1",
        school_id: "school-1",
        approved: true,
        verified: true,
        created_at: "2026-01-01T00:00:00Z",
      },
      {
        id: "s2",
        name: "Bob",
        role: "student",
        teacher_id: "teacher-1",
        school_id: "school-1",
        approved: false,
        verified: true,
        created_at: "2026-01-02T00:00:00Z",
      },
      {
        id: "s3",
        name: "Cara",
        role: "student",
        teacher_id: null,
        school_id: "school-1",
        approved: false,
        verified: true,
        created_at: "2026-01-03T00:00:00Z",
      },
    ];

    const mocks = setupStudentsMocks(initialStudents, [{ user_id: "s1" }, { user_id: "s1" }]);

    const { result, unmount } = renderHook(() => useManageStudents(appState));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(mocks.orFilters[0]).toBe(
      "teacher_id.eq.teacher-1,and(teacher_id.is.null,school_id.eq.school-1)",
    );
    expect(result.current.students).toHaveLength(3);
    expect(result.current.myStudents.map((s) => s.id)).toEqual(["s1", "s2"]);
    expect(result.current.unlinkedStudents.map((s) => s.id)).toEqual(["s3"]);
    expect(result.current.pendingStudents.map((s) => s.id)).toEqual(["s2"]);
    expect(result.current.quizCounts).toEqual({ s1: 2 });
    unmount();
  });

  it("subscribes to users Realtime UPDATE filtered by teacher_id and calls supabase.removeChannel on unmount", async () => {
    const pendingStudent = {
      id: "s2",
      name: "Bob",
      role: "student",
      teacher_id: "teacher-1",
      school_id: "school-1",
      approved: false,
      verified: true,
      created_at: "2026-01-02T00:00:00Z",
    };

    const mocks = setupStudentsMocks([pendingStudent]);
    const { result, unmount } = renderHook(() => useManageStudents(appState));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(mockSupabase.channel).toHaveBeenCalledWith("manage-students-realtime-teacher-1");

    const updateHandler = mocks.registeredHandlers.find(
      (h) =>
        h.filter.table === "users" &&
        h.filter.event === "UPDATE" &&
        h.filter.filter === "teacher_id=eq.teacher-1",
    );
    expect(updateHandler).toBeDefined();

    act(() => {
      updateHandler.callback({
        new: { ...pendingStudent, approved: true },
      });
    });

    expect(result.current.pendingStudents).toEqual([]);
    expect(result.current.students[0].approved).toBe(true);

    unmount();
    expect(mockSupabase.removeChannel).toHaveBeenCalledTimes(1);
    expect(mockSupabase.removeChannel).toHaveBeenCalledWith(mocks.channelMock);
  });

  it("approving a pending student updates users with { approved: true } and updates local state", async () => {
    const initialStudents = [
      {
        id: "s1",
        name: "Alice",
        role: "student",
        teacher_id: "teacher-1",
        school_id: "school-1",
        approved: true,
        verified: true,
        created_at: "2026-01-01T00:00:00Z",
      },
      {
        id: "s2",
        name: "Bob",
        role: "student",
        teacher_id: "teacher-1",
        school_id: "school-1",
        approved: false,
        verified: true,
        created_at: "2026-01-02T00:00:00Z",
      },
    ];

    const mocks = setupStudentsMocks(initialStudents);
    const { result, unmount } = renderHook(() => useManageStudents(appState));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.pendingStudents.map((s) => s.id)).toEqual(["s2"]);

    await act(async () => {
      await result.current.handleApprove("s2");
    });

    expect(mocks.updateCalls).toEqual([{ approved: true }]);
    expect(result.current.pendingStudents).toEqual([]);
    expect(result.current.students.find((s) => s.id === "s2")?.approved).toBe(true);
    expect(result.current.alertModal).toMatchObject({
      isOpen: true,
      type: "success",
    });
    unmount();
  });
});
