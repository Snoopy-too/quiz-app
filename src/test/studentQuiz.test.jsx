import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import "../i18n";
import StudentQuiz from "../components/students/StudentQuiz";
import { supabase } from "../supabaseClient";

const mockState = {
  session: null,
  quiz: null,
  participant: null,
  questions: [],
  existingAnswer: null,
  completedCorrectCount: 0,
  correctOptionIndex: 0,
  submitRpcImpl: null,
  channels: [],
};

function makeThenableQuery(resolveFn) {
  const chain = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    order: vi.fn(() => chain),
    insert: vi.fn(() => chain),
    maybeSingle: vi.fn(() => Promise.resolve(resolveFn("maybeSingle"))),
    single: vi.fn(() => Promise.resolve(resolveFn("single"))),
    then: (resolve, reject) => Promise.resolve(resolveFn("list")).then(resolve, reject),
  };
  return chain;
}

vi.mock("../supabaseClient", () => ({
  supabase: {
    channel: vi.fn((name) => {
      const ch = {
        name,
        on: vi.fn(() => ch),
        subscribe: vi.fn((cb) => {
          cb?.("SUBSCRIBED");
          return ch;
        }),
        unsubscribe: vi.fn(),
      };
      mockState.channels.push(ch);
      return ch;
    }),
    removeChannel: vi.fn(),
    from: vi.fn((table) => {
      if (table === "quiz_sessions") {
        return makeThenableQuery((mode) =>
          mode === "single"
            ? { data: mockState.session, error: null }
            : { data: mockState.session ? [mockState.session] : [], error: null },
        );
      }
      if (table === "quizzes") {
        return makeThenableQuery(() => ({
          data: mockState.quiz ? [mockState.quiz] : [],
          error: null,
        }));
      }
      if (table === "session_participants") {
        return makeThenableQuery(() => ({
          data: mockState.participant,
          error: null,
        }));
      }
      if (table === "quiz_answers") {
        return makeThenableQuery((mode) => {
          if (mode === "maybeSingle") {
            return { data: mockState.existingAnswer, error: null };
          }
          return { data: [], count: mockState.completedCorrectCount, error: null };
        });
      }
      if (table === "themes") {
        return makeThenableQuery(() => ({ data: [], error: null }));
      }
      return makeThenableQuery(() => ({ data: [], error: null }));
    }),
    rpc: vi.fn((fnName, params) => {
      if (fnName === "get_student_session_questions") {
        return Promise.resolve({ data: mockState.questions, error: null });
      }
      if (fnName === "submit_live_answer") {
        if (mockState.submitRpcImpl) {
          return mockState.submitRpcImpl(params);
        }
        return Promise.resolve({
          data: [
            {
              is_correct: true,
              points_earned: 150,
              new_score: 150,
              correct_option_index: mockState.correctOptionIndex,
            },
          ],
          error: null,
        });
      }
      if (fnName === "get_session_question_answer") {
        return Promise.resolve({ data: mockState.correctOptionIndex, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    }),
  },
}));

const baseUser = { id: "student-1", name: "Alice", role: "student" };

const sampleQuestions = [
  {
    id: "q-1",
    question_text: "What is 2 + 2?",
    time_limit: 30,
    points: 100,
    options: [
      { text: "3" },
      { text: "4" },
      { text: "5" },
      { text: "6" },
    ],
  },
  {
    id: "q-2",
    question_text: "Capital of Japan?",
    time_limit: 30,
    points: 100,
    options: [
      { text: "Osaka" },
      { text: "Tokyo" },
      { text: "Kyoto" },
      { text: "Sapporo" },
    ],
  },
];

describe("StudentQuiz", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.channels = [];
    mockState.existingAnswer = null;
    mockState.completedCorrectCount = 0;
    mockState.correctOptionIndex = 1;
    mockState.submitRpcImpl = null;
    mockState.quiz = {
      id: "quiz-1",
      title: "Algebra Warmup",
      is_survey: false,
      theme_id: null,
    };
    mockState.participant = {
      id: "part-1",
      session_id: "sess-1",
      user_id: "student-1",
      score: 0,
      team_id: null,
    };
    mockState.questions = sampleQuestions;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders waiting lobby with quiz title and cleans up Realtime channel on unmount", async () => {
    mockState.session = {
      id: "sess-1",
      quiz_id: "quiz-1",
      pin: "482910",
      status: "waiting",
      mode: "classic",
      current_question_index: 0,
    };

    const { unmount } = render(
      <StudentQuiz
        sessionId="sess-1"
        appState={{ currentUser: baseUser }}
        setView={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("You're in!")).toBeInTheDocument();
      expect(supabase.channel).toHaveBeenCalledWith("student-session-sess-1");
    });
    expect(screen.getByText("Waiting for the teacher to start the quiz...")).toBeInTheDocument();
    expect(screen.getByText("Algebra Warmup")).toBeInTheDocument();

    unmount();

    expect(supabase.removeChannel).toHaveBeenCalledTimes(1);
    expect(supabase.removeChannel).toHaveBeenCalledWith(mockState.channels[0]);
  });

  it("displays active question options, submits via submit_live_answer RPC, prevents double submission, and updates score/feedback", async () => {
    vi.useFakeTimers();
    mockState.session = {
      id: "sess-1",
      quiz_id: "quiz-1",
      status: "question_active",
      mode: "classic",
      current_question_index: 0,
      randomize_answers: false,
    };

    let resolveSubmit;
    const submitPromise = new Promise((resolve) => {
      resolveSubmit = resolve;
    });
    mockState.submitRpcImpl = () => submitPromise;

    render(
      <StudentQuiz
        sessionId="sess-1"
        appState={{ currentUser: baseUser }}
        setView={vi.fn()}
      />,
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(screen.getByText("What is 2 + 2?")).toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument();

    // Advance past the 4-second answer reveal countdown
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4100);
    });

    const option4Button = screen.getByRole("button", { name: "4" });
    const option3Button = screen.getByRole("button", { name: "3" });
    expect(option4Button).toBeEnabled();

    // Rapid double-click while RPC is still in-flight should only call submit_live_answer once
    fireEvent.click(option4Button);
    fireEvent.click(option3Button);

    const submitCalls = supabase.rpc.mock.calls.filter(([name]) => name === "submit_live_answer");
    expect(submitCalls).toHaveLength(1);
    expect(submitCalls[0][1]).toMatchObject({
      p_session_id: "sess-1",
      p_participant_id: "part-1",
      p_question_id: "q-1",
      p_selected_option_index: 1,
    });

    await act(async () => {
      resolveSubmit({
        data: [
          {
            is_correct: true,
            points_earned: 150,
            new_score: 150,
            correct_option_index: 1,
          },
        ],
        error: null,
      });
      await Promise.resolve();
    });

    expect(screen.getByText("150")).toBeInTheDocument();
    expect(screen.getByText(/Correct!/)).toBeInTheDocument();
    expect(screen.getByText(/\+150 Points!/)).toBeInTheDocument();
    expect(option4Button).toBeDisabled();
    expect(option3Button).toBeDisabled();
  });

  it("renders showing_results state with correct answer feedback and score without crashing", async () => {
    mockState.session = {
      id: "sess-1",
      quiz_id: "quiz-1",
      status: "showing_results",
      mode: "classic",
      current_question_index: 0,
    };
    mockState.participant = {
      id: "part-1",
      session_id: "sess-1",
      user_id: "student-1",
      score: 250,
      team_id: null,
    };
    mockState.existingAnswer = {
      selected_option_index: 1,
      is_correct: true,
      points_earned: 150,
    };
    mockState.correctOptionIndex = 1;

    render(
      <StudentQuiz
        sessionId="sess-1"
        appState={{ currentUser: baseUser }}
        setView={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("The correct answer was:")).toBeInTheDocument();
      expect(screen.getByText("Correct!")).toBeInTheDocument();
    });
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("250")).toBeInTheDocument();
    expect(screen.getByText("Waiting for next question...")).toBeInTheDocument();
  });

  it("renders completed screen with final score and clears active session storage", async () => {
    localStorage.setItem(
      "quizapp_active_session",
      JSON.stringify({ sessionId: "sess-1", quizTitle: "Algebra Warmup" }),
    );
    mockState.session = {
      id: "sess-1",
      quiz_id: "quiz-1",
      status: "completed",
      mode: "classic",
      current_question_index: 1,
    };
    mockState.participant = {
      id: "part-1",
      session_id: "sess-1",
      user_id: "student-1",
      score: 320,
      team_id: null,
    };
    mockState.completedCorrectCount = 2;

    const setView = vi.fn();
    render(
      <StudentQuiz
        sessionId="sess-1"
        appState={{ currentUser: baseUser }}
        setView={setView}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Quiz Complete!")).toBeInTheDocument();
    });
    expect(screen.getByText("Final Score")).toBeInTheDocument();
    expect(screen.getByText("320")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText("2 / 2")).toBeInTheDocument();
    });
    expect(localStorage.getItem("quizapp_active_session")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Back to Dashboard" }));
    expect(setView).toHaveBeenCalledWith("student-dashboard");
  });
});
