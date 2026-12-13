import { QueryClient } from "@tanstack/react-query";

/** Creates the production TanStack Query client with classroom-safe defaults. */
export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        retry: 1,
        refetchOnWindowFocus: true,
      },
    },
  });
}

/** Creates an isolated, non-retrying QueryClient for unit and component tests. */
export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export const queryKeys = {
  teacherDashboard: (teacherId: string | undefined) =>
    ["teacherDashboard", teacherId] as const,
  studentDashboard: (studentId: string | undefined) =>
    ["studentDashboard", studentId] as const,
  pendingAssignments: (studentId: string | undefined) =>
    ["pendingAssignments", studentId] as const,
  vocabLists: (teacherId: string | undefined, schoolId: string | null | undefined) =>
    ["vocabLists", teacherId, schoolId ?? null] as const,
  publicQuizzes: (
    viewType: string,
    userId: string | null,
    schoolId: string | null,
  ) => ["publicQuizzes", viewType, userId, schoolId] as const,
  adminUsers: () => ["adminUsers"] as const,
  adminSchools: () => ["adminSchools"] as const,
};
