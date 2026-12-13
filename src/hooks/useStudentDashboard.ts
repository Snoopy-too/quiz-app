import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchStudentDashboardSummary } from "../infrastructure/dashboardRepository";
import { queryKeys } from "../infrastructure/queryClient";
import type { StudentDashboardSummary } from "../schemas/dashboard";

/** Fetches and caches student dashboard summary metrics with TanStack Query. */
export function useStudentDashboard(studentId: string | undefined, enabled = true) {
  const queryClient = useQueryClient();
  const isActive = Boolean(studentId && enabled);

  const query = useQuery<StudentDashboardSummary>({
    queryKey: queryKeys.studentDashboard(studentId),
    queryFn: () => fetchStudentDashboardSummary(studentId!),
    enabled: isActive,
    staleTime: 30_000,
  });

  const dismissActiveSession = useCallback(() => {
    if (!studentId) return;
    queryClient.setQueryData<StudentDashboardSummary | undefined>(
      queryKeys.studentDashboard(studentId),
      (prev) => (prev ? { ...prev, activeSession: null } : prev),
    );
  }, [queryClient, studentId]);

  const refetch = useCallback(async () => {
    await query.refetch();
  }, [query]);

  return {
    data: query.data ?? null,
    loading: isActive && query.isPending,
    error: query.error
      ? query.error instanceof Error
        ? query.error.message
        : "Failed to load student dashboard"
      : null,
    refetch,
    dismissActiveSession,
  };
}
