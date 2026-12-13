import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchTeacherDashboardSummary } from "../infrastructure/dashboardRepository";
import { queryKeys } from "../infrastructure/queryClient";
import type { TeacherDashboardSummary } from "../schemas/dashboard";

/** Fetches and caches teacher dashboard summary metrics with TanStack Query. */
export function useTeacherDashboard(teacherId: string | undefined) {
  const query = useQuery<TeacherDashboardSummary>({
    queryKey: queryKeys.teacherDashboard(teacherId),
    queryFn: () => fetchTeacherDashboardSummary(teacherId!),
    enabled: Boolean(teacherId),
    staleTime: 30_000,
  });

  const refetch = useCallback(async () => {
    await query.refetch();
  }, [query]);

  return {
    data: query.data ?? null,
    loading: Boolean(teacherId) && query.isPending,
    error: query.error
      ? query.error instanceof Error
        ? query.error.message
        : "Failed to load dashboard summary"
      : null,
    refetch,
  };
}
