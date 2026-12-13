import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import "../i18n";
import { useReports } from "../hooks/useReports";
import { supabase } from "../supabaseClient";

const mockState = {
  user: { id: "teacher-1" },
  quizzes: [],
  students: [],
  sessionParticipants: [],
  quizAssignments: [],
  quizSessions: [],
  questions: [],
  quizAnswers: [],
  assignmentAnswers: [],
  rpcResult: { data: [], error: null },
  inCalls: [],
};

function makeQuery(table, resolver) {
  const filters = [];
  const chain = {
    select: vi.fn(() => chain),
    eq: vi.fn((col, val) => {
      filters.push({ op: "eq", col, val });
      return chain;
    }),
    in: vi.fn((col, vals) => {
      mockState.inCalls.push({ table, col, vals });
      filters.push({ op: "in", col, val: vals });
      return chain;
    }),
    order: vi.fn(() => chain),
    single: vi.fn(() => Promise.resolve(resolver(filters, "single"))),
    then: (resolve, reject) =>
      Promise.resolve(resolver(filters, "list")).then(resolve, reject),
  };
  return chain;
}

vi.mock("../supabaseClient", () => ({
  supabase: {
    auth: {
      getUser: vi.fn(() => Promise.resolve({ data: { user: mockState.user } })),
    },
    rpc: vi.fn(() => Promise.resolve(mockState.rpcResult)),
    from: vi.fn((table) => {
      if (table === "quizzes") {
        return makeQuery(table, () => ({ data: mockState.quizzes, error: null }));
      }
      if (table === "users") {
        return makeQuery(table, () => ({ data: mockState.students, error: null }));
      }
      if (table === "session_participants") {
        return makeQuery(table, () => ({
          data: mockState.sessionParticipants,
          error: null,
        }));
      }
      if (table === "quiz_assignments") {
        return makeQuery(table, () => ({
          data: mockState.quizAssignments,
          error: null,
        }));
      }
      if (table === "quiz_sessions") {
        return makeQuery(table, () => ({
          data: mockState.quizSessions,
          error: null,
        }));
      }
      if (table === "questions") {
        return makeQuery(table, () => ({
          data: mockState.questions,
          error: null,
        }));
      }
      if (table === "quiz_answers") {
        return makeQuery(table, () => ({
          data: mockState.quizAnswers,
          error: null,
        }));
      }
      if (table === "assignment_answers") {
        return makeQuery(table, () => ({
          data: mockState.assignmentAnswers,
          error: null,
        }));
      }
      return makeQuery(table, () => ({ data: [], error: null }));
    }),
  },
}));

describe("useReports", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.user = { id: "teacher-1" };
    mockState.quizzes = [
      {
        id: "quiz-course",
        title: "Course Quiz",
        created_at: "2026-05-01T00:00:00Z",
        is_course_material: true,
        is_survey: false,
        quiz_sessions: [{ id: "s1", status: "completed", created_at: "2026-05-03T00:00:00Z" }],
        quiz_assignments: [],
      },
      {
        id: "quiz-noncourse",
        title: "Trivia Quiz",
        created_at: "2026-05-01T00:00:00Z",
        is_course_material: false,
        is_survey: false,
        quiz_sessions: [],
        quiz_assignments: [{ id: "a1", status: "completed", completed_at: "2026-05-02T00:00:00Z" }],
      },
      {
        id: "quiz-survey",
        title: "Feedback Survey",
        created_at: "2026-05-01T00:00:00Z",
        is_course_material: false,
        is_survey: true,
        quiz_sessions: [{ id: "s2", status: "completed", created_at: "2026-05-01T00:00:00Z" }],
        quiz_assignments: [],
      },
    ];
    mockState.students = [];
    mockState.sessionParticipants = [];
    mockState.quizAssignments = [];
    mockState.quizSessions = [];
    mockState.questions = [];
    mockState.quizAnswers = [];
    mockState.assignmentAnswers = [];
    mockState.rpcResult = { data: [], error: null };
    mockState.inCalls = [];
  });

  it("lazy-loads student performance only when showStudentPerformance becomes true and filters report tabs", async () => {
    const rpcRows = [
      {
        student_id: "s1",
        name: "Alice",
        studentIdNo: "1001",
        quizzesParticipated: 3,
        averageAccuracy: "90.0",
        courseAccuracy: "95.0",
        nonCourseAccuracy: "80.0",
      },
    ];
    mockState.rpcResult = { data: rpcRows, error: null };

    const { result } = renderHook(() =>
      useReports({ setView: vi.fn() }),
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    // Not loaded on mount while showStudentPerformance is false
    expect(supabase.rpc).not.toHaveBeenCalled();
    expect(result.current.studentPerformance).toEqual([]);

    // reportTab filtering excludes surveys in 'all' and scopes by tab
    expect(result.current.filteredQuizzes.map((q) => q.id)).toEqual([
      "quiz-course",
      "quiz-noncourse",
    ]);
    act(() => result.current.setReportTab("course"));
    expect(result.current.filteredQuizzes.map((q) => q.id)).toEqual(["quiz-course"]);
    act(() => result.current.setReportTab("non-course"));
    expect(result.current.filteredQuizzes.map((q) => q.id)).toEqual(["quiz-noncourse"]);
    act(() => result.current.setReportTab("survey"));
    expect(result.current.filteredQuizzes.map((q) => q.id)).toEqual(["quiz-survey"]);

    // Trigger lazy load
    act(() => {
      result.current.setShowStudentPerformance(true);
    });

    await waitFor(() => {
      expect(result.current.studentPerformance).toEqual(rpcRows);
    });
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
    expect(supabase.rpc).toHaveBeenCalledWith("get_teacher_student_performance", {
      p_teacher_id: "teacher-1",
    });
  });

  it("falls back to client-side aggregation when get_teacher_student_performance returns 42883", async () => {
    mockState.rpcResult = {
      data: null,
      error: { code: "42883", message: "function does not exist" },
    };
    mockState.students = [
      { id: "s1", name: "Alice", student_id: "1001" },
      { id: "s2", name: "Bob", student_id: "1002" },
    ];
    mockState.sessionParticipants = [
      {
        user_id: "s1",
        session_id: "sess-1",
        quiz_answers: [
          { is_correct: true },
          { is_correct: true },
          { is_correct: true },
          { is_correct: false },
        ],
        quiz_sessions: {
          quiz_id: "q-course",
          status: "completed",
          quizzes: { is_course_material: true, is_survey: false, questions: [{ count: 4 }] },
        },
      },
      {
        // Incomplete session should be excluded
        user_id: "s1",
        session_id: "sess-waiting",
        quiz_answers: [{ is_correct: false }],
        quiz_sessions: {
          quiz_id: "q-course",
          status: "waiting",
          quizzes: { is_course_material: true, is_survey: false, questions: [{ count: 1 }] },
        },
      },
      {
        // Survey session should be excluded
        user_id: "s1",
        session_id: "sess-survey",
        quiz_answers: [{ is_correct: true }],
        quiz_sessions: {
          quiz_id: "q-survey",
          status: "completed",
          quizzes: { is_course_material: false, is_survey: true, questions: [{ count: 1 }] },
        },
      },
      {
        user_id: "s2",
        session_id: "sess-1",
        quiz_answers: [
          { is_correct: true },
          { is_correct: true },
          { is_correct: false },
          { is_correct: false },
        ],
        quiz_sessions: {
          quiz_id: "q-course",
          status: "completed",
          quizzes: { is_course_material: true, is_survey: false, questions: [{ count: 4 }] },
        },
      },
    ];
    mockState.quizAssignments = [
      {
        id: "assign-1",
        student_id: "s1",
        total_questions: 2,
        assignment_answers: [{ is_correct: true }, { is_correct: true }],
        quizzes: { is_course_material: false, is_survey: false, questions: [{ count: 2 }] },
      },
      {
        id: "assign-survey",
        student_id: "s1",
        total_questions: 1,
        assignment_answers: [{ is_correct: false }],
        quizzes: { is_course_material: false, is_survey: true, questions: [{ count: 1 }] },
      },
    ];

    const { result } = renderHook(() =>
      useReports({ setView: vi.fn() }),
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    act(() => {
      result.current.setShowStudentPerformance(true);
    });

    await waitFor(() => {
      expect(result.current.studentPerformance).toHaveLength(2);
    });

    expect(result.current.studentPerformance).toEqual([
      {
        student_id: "s1",
        name: "Alice",
        studentIdNo: "1001",
        quizzesParticipated: 2,
        averageAccuracy: "83.3",
        courseAccuracy: "75.0",
        nonCourseAccuracy: "100.0",
      },
      {
        student_id: "s2",
        name: "Bob",
        studentIdNo: "1002",
        quizzesParticipated: 1,
        averageAccuracy: "50.0",
        courseAccuracy: "50.0",
        nonCourseAccuracy: "0.0",
      },
    ]);
  });

  it("aggregates per-question and per-student statistics across live sessions and assignments", async () => {
    mockState.quizSessions = [
      { id: "sess-1", created_at: "2026-05-01T10:00:00Z", status: "completed" },
    ];
    mockState.quizAssignments = [
      {
        id: "assign-1",
        completed_at: "2026-05-02T10:00:00Z",
        score: 100,
        status: "completed",
        student_id: "s3",
        users: { name: "Carol", email: "carol@test.com", student_id: "1003" },
      },
    ];
    mockState.questions = [
      { id: "q1", question_text: "Q1", options: [{ text: "A" }, { text: "B" }] },
      { id: "q2", question_text: "Q2", options: [{ text: "X" }, { text: "Y" }] },
    ];
    mockState.sessionParticipants = [
      {
        id: "part-1",
        user_id: "s1",
        session_id: "sess-1",
        score: 200,
        joined_at: "2026-05-01T10:00:00Z",
        users: { name: "Alice", email: "alice@test.com", student_id: "1001" },
      },
      {
        id: "part-2",
        user_id: "s2",
        session_id: "sess-1",
        score: 50,
        joined_at: "2026-05-01T10:01:00Z",
        users: { name: "Bob", email: "bob@test.com", student_id: "1002" },
      },
    ];
    mockState.quizAnswers = [
      { question_id: "q1", selected_option_index: 0, is_correct: true, points_earned: 100, participant_id: "part-1" },
      { question_id: "q2", selected_option_index: 1, is_correct: true, points_earned: 100, participant_id: "part-1" },
      { question_id: "q1", selected_option_index: 1, is_correct: false, points_earned: 0, participant_id: "part-2" },
      { question_id: "q2", selected_option_index: 1, is_correct: true, points_earned: 50, participant_id: "part-2" },
      // Orphan answer not belonging to a fetched participant should be ignored
      { question_id: "q1", selected_option_index: 1, is_correct: false, points_earned: 0, participant_id: "orphan-part" },
    ];
    mockState.assignmentAnswers = [
      { question_id: "q1", selected_option_index: 0, is_correct: true, points_earned: 100, assignment_id: "assign-1" },
      { question_id: "q2", selected_option_index: 0, is_correct: false, points_earned: 0, assignment_id: "assign-1" },
    ];

    const { result } = renderHook(() =>
      useReports({ setView: vi.fn() }),
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    const targetQuiz = result.current.quizzes[0];
    act(() => {
      result.current.handleQuizSelect(targetQuiz);
    });

    await waitFor(() => {
      expect(result.current.quizStats).not.toBeNull();
      expect(result.current.loading).toBe(false);
    });

    const stats = result.current.quizStats;
    expect(stats.totalSessions).toBe(1);
    expect(stats.totalAssignments).toBe(1);
    expect(stats.totalParticipants).toBe(3);
    expect(stats.averageScore).toBe("117");
    expect(stats.overallAccuracy).toBe("66.7");

    expect(stats.questionAnalytics[0]).toMatchObject({
      id: "q1",
      totalAnswers: 3,
      correctAnswers: 2,
      accuracy: 66.7,
      optionCounts: { 0: 2, 1: 1 },
      mostCommonWrongAnswer: { index: 1, count: 1, text: "B" },
      difficultyKey: "difficultyMedium",
    });

    expect(stats.questionAnalytics[1]).toMatchObject({
      id: "q2",
      totalAnswers: 3,
      correctAnswers: 2,
      accuracy: 66.7,
      optionCounts: { 0: 1, 1: 2 },
      mostCommonWrongAnswer: { index: 0, count: 1, text: "X" },
    });

    expect(stats.studentPerformance).toEqual([
      {
        id: "part-1",
        studentId: "s1",
        name: "Alice",
        studentIdNo: "1001",
        score: 200,
        questionsAnswered: 2,
        correctAnswers: 2,
        accuracy: "100.0",
        type: "session",
        takenAt: "2026-05-01T10:00:00Z",
        rank: 1,
      },
      {
        id: "assign-1",
        studentId: "s3",
        name: "Carol",
        studentIdNo: "1003",
        score: 100,
        questionsAnswered: 2,
        correctAnswers: 1,
        accuracy: "50.0",
        type: "assignment",
        takenAt: "2026-05-02T10:00:00Z",
        rank: 2,
      },
      {
        id: "part-2",
        studentId: "s2",
        name: "Bob",
        studentIdNo: "1002",
        score: 50,
        questionsAnswered: 2,
        correctAnswers: 1,
        accuracy: "50.0",
        type: "session",
        takenAt: "2026-05-01T10:01:00Z",
        rank: 3,
      },
    ]);
  });

  it("returns empty performance without querying .in('user_id', []) when teacher has 0 students on fallback path", async () => {
    mockState.rpcResult = {
      data: null,
      error: { code: "42883", message: "function does not exist" },
    };
    mockState.students = [];

    const { result } = renderHook(() =>
      useReports({ setView: vi.fn() }),
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    act(() => {
      result.current.setShowStudentPerformance(true);
    });

    await waitFor(() => {
      expect(result.current.studentPerformanceLoading).toBe(false);
    });

    expect(result.current.studentPerformance).toEqual([]);
    expect(result.current.error).toBeNull();
    expect(mockState.inCalls).toEqual([]);
  });
});
