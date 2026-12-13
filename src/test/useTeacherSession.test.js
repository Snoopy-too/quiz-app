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

import useTeacherSession from "../hooks/useTeacherSession";

function setupSupabaseMocks({
  session,
  quiz,
  questions,
  participants,
  liveAnswers = [],
  teamMembers = [],
  teamParticipantsForEnd = [],
}) {
  const registeredHandlers = [];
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

  const sessionUpdateCalls = [];
  const sessionParticipantsSelectCalls = [];
  const teamMembersInCalls = [];
  const sessionParticipantsUpsertCalls = [];

  mockSupabase.channel.mockReturnValue(channelMock);
  mockSupabase.removeChannel.mockImplementation(() => {});
  mockSupabase.rpc.mockResolvedValue({ data: null, error: null });

  mockSupabase.from.mockImplementation((table) => {
    if (table === "quiz_sessions") {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => {
            const listPromise = Promise.resolve({ data: [session], error: null });
            listPromise.single = vi.fn(() => Promise.resolve({ data: session, error: null }));
            return listPromise;
          }),
        })),
        update: vi.fn((payload) => {
          sessionUpdateCalls.push(payload);
          return {
            eq: vi.fn(() => {
              const res = Promise.resolve({ data: [{ ...session, ...payload }], error: null });
              res.select = vi.fn(() => Promise.resolve({ data: [{ ...session, ...payload }], error: null }));
              return res;
            }),
          };
        }),
      };
    }

    if (table === "quizzes") {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => Promise.resolve({ data: [quiz], error: null })),
        })),
      };
    }

    if (table === "questions") {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn(() => Promise.resolve({ data: questions, error: null })),
          })),
        })),
      };
    }

    if (table === "session_participants") {
      return {
        select: vi.fn((cols) => {
          sessionParticipantsSelectCalls.push(cols);
          return {
            eq: vi.fn(() => ({
              order: vi.fn(() => Promise.resolve({ data: participants, error: null })),
              eq: vi.fn(() => Promise.resolve({ data: teamParticipantsForEnd, error: null })),
            })),
          };
        }),
        upsert: vi.fn((rows, opts) => {
          sessionParticipantsUpsertCalls.push({ rows, opts });
          return Promise.resolve({ error: null });
        }),
      };
    }

    if (table === "quiz_answers") {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => Promise.resolve({ data: liveAnswers, error: null })),
          })),
        })),
      };
    }

    if (table === "team_members") {
      return {
        select: vi.fn(() => ({
          in: vi.fn((col, ids) => {
            teamMembersInCalls.push({ col, ids });
            return Promise.resolve({ data: teamMembers, error: null });
          }),
        })),
      };
    }

    if (table === "themes") {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => Promise.resolve({ data: [], error: null })),
        })),
      };
    }

    return {
      select: vi.fn(() => ({
        eq: vi.fn(() => Promise.resolve({ data: [], error: null })),
      })),
    };
  });

  return {
    channelMock,
    registeredHandlers,
    sessionUpdateCalls,
    sessionParticipantsSelectCalls,
    teamMembersInCalls,
    sessionParticipantsUpsertCalls,
  };
}

describe("useTeacherSession", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  it("loads session, quiz, questions, and participants on mount and sets loading to false", async () => {
    const mockSession = {
      id: "sess-1",
      quiz_id: "quiz-1",
      status: "waiting",
      mode: "classic",
      current_question_index: 0,
    };
    const mockQuiz = { id: "quiz-1", title: "Biology 101", theme_id: null };
    const mockQuestions = [
      { id: "q1", question_text: "What is ATP?", time_limit: 20, order_index: 0 },
      { id: "q2", question_text: "What is DNA?", time_limit: 30, order_index: 1 },
    ];
    const mockParticipants = [
      { id: "p1", user_id: "u1", score: 0, users: { name: "Alice", avatar_url: null } },
    ];

    setupSupabaseMocks({
      session: mockSession,
      quiz: mockQuiz,
      questions: mockQuestions,
      participants: mockParticipants,
    });

    const { result, unmount } = renderHook(() => useTeacherSession("sess-1"));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.error).toBeNull();
    expect(result.current.session).toEqual(mockSession);
    expect(result.current.quiz).toEqual(mockQuiz);
    expect(result.current.questions).toEqual(mockQuestions);
    expect(result.current.participants).toEqual(mockParticipants);
    unmount();
  });

  it("subscribes to teacher-session channel, merges quiz_answers INSERT into liveAnswers and participant score without refetching, and removes channel on unmount", async () => {
    const mockSession = {
      id: "sess-2",
      quiz_id: "quiz-2",
      status: "question_active",
      mode: "classic",
      current_question_index: 0,
    };
    const mockQuiz = { id: "quiz-2", title: "Chemistry", theme_id: null };
    const mockQuestions = [
      { id: "q1", question_text: "H2O?", time_limit: 30, order_index: 0 },
    ];
    const mockParticipants = [
      { id: "p2", user_id: "u2", score: 200, users: { name: "Bob", avatar_url: null } },
      { id: "p1", user_id: "u1", score: 100, users: { name: "Alice", avatar_url: null } },
    ];

    const mocks = setupSupabaseMocks({
      session: mockSession,
      quiz: mockQuiz,
      questions: mockQuestions,
      participants: mockParticipants,
      liveAnswers: [],
    });

    const { result, unmount } = renderHook(() => useTeacherSession("sess-2"));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.currentQuestion?.id).toBe("q1");
    });

    expect(mockSupabase.channel).toHaveBeenCalledTimes(1);
    expect(mockSupabase.channel).toHaveBeenCalledWith("teacher-session-sess-2");
    expect(mocks.registeredHandlers).toHaveLength(3);

    const participantFetchesBeforeInsert = mocks.sessionParticipantsSelectCalls.length;
    const quizAnswersHandler = mocks.registeredHandlers.find(
      (h) => h.filter.table === "quiz_answers" && h.filter.event === "INSERT",
    );
    expect(quizAnswersHandler).toBeDefined();

    act(() => {
      quizAnswersHandler.callback({
        eventType: "INSERT",
        new: {
          id: "ans-1",
          session_id: "sess-2",
          question_id: "q1",
          participant_id: "p1",
          points_earned: 1500,
          is_correct: true,
        },
      });
    });

    expect(result.current.liveAnswers).toHaveLength(1);
    expect(result.current.liveAnswers[0].id).toBe("ans-1");
    expect(result.current.participants[0]).toMatchObject({ id: "p1", score: 1600 });
    expect(result.current.participants[1]).toMatchObject({ id: "p2", score: 200 });
    expect(mocks.sessionParticipantsSelectCalls.length).toBe(participantFetchesBeforeInsert);

    unmount();
    expect(mockSupabase.removeChannel).toHaveBeenCalledTimes(1);
    expect(mockSupabase.removeChannel).toHaveBeenCalledWith(mocks.channelMock);
  });

  it("endQuiz('completed') updates session status and batches shared-device team attribution via team_members and session_participants.upsert", async () => {
    const mockSession = {
      id: "sess-team",
      quiz_id: "quiz-team",
      status: "question_active",
      mode: "team",
      current_question_index: 0,
    };
    const mockQuiz = { id: "quiz-team", title: "Team Trivia", theme_id: null };
    const mockQuestions = [
      { id: "q1", question_text: "Capital of France?", time_limit: 20, order_index: 0 },
    ];
    const teamParticipants = [
      {
        id: "sp-1",
        user_id: "u1",
        team_id: "team-1",
        is_team_entry: true,
        score: 2500,
        users: { name: "Alice", avatar_url: null },
        teams: { id: "team-1", name: "Alpha", is_shared_device: true },
      },
    ];
    const teamMembers = [
      { team_id: "team-1", student_id: "u1", users: { name: "Alice" } },
      { team_id: "team-1", student_id: "u2", users: { name: "Bob" } },
      { team_id: "team-1", student_id: "u3", users: { name: "Cara" } },
    ];

    const mocks = setupSupabaseMocks({
      session: mockSession,
      quiz: mockQuiz,
      questions: mockQuestions,
      participants: teamParticipants,
      teamMembers,
      teamParticipantsForEnd: teamParticipants,
    });

    const { result, unmount } = renderHook(() => useTeacherSession("sess-team"));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.endQuiz("completed");
    });

    expect(mocks.sessionUpdateCalls).toContainEqual({ status: "completed" });
    expect(mocks.teamMembersInCalls).toContainEqual({ col: "team_id", ids: ["team-1"] });
    expect(mocks.sessionParticipantsUpsertCalls).toHaveLength(1);
    expect(mocks.sessionParticipantsUpsertCalls[0]).toEqual({
      rows: [
        {
          session_id: "sess-team",
          user_id: "u2",
          team_id: "team-1",
          is_team_entry: true,
          score: 2500,
        },
        {
          session_id: "sess-team",
          user_id: "u3",
          team_id: "team-1",
          is_team_entry: true,
          score: 2500,
        },
      ],
      opts: { onConflict: "session_id,user_id" },
    });
    expect(mockSupabase.rpc).toHaveBeenCalledWith("cleanup_session_teams", {
      p_session_id: "sess-team",
    });
    expect(result.current.session?.status).toBe("completed");
    unmount();
  });
});
