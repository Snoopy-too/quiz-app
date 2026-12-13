import { useCallback, useEffect, useRef, useState } from "react";
import { fetchTeacherDashboardSummary } from "../infrastructure/dashboardRepository";
import type { TeacherDashboardSummary } from "../schemas/dashboard";

const FOCUS_REFETCH_COOLDOWN_MS = 30_000;

export function useTeacherDashboard(teacherId: string | undefined) {
  const [data, setData] = useState<TeacherDashboardSummary | null>(null);
  const [loadedTeacherId, setLoadedTeacherId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lastFetchedAtRef = useRef<number>(0);

  const load = useCallback(async () => {
    if (!teacherId) {
      return;
    }

    lastFetchedAtRef.current = Date.now();
    try {
      setError(null);
      const summary = await fetchTeacherDashboardSummary(teacherId);
      setData(summary);
      lastFetchedAtRef.current = Date.now();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard summary");
    } finally {
      setLoadedTeacherId(teacherId);
    }
  }, [teacherId]);

  useEffect(() => {
    if (!teacherId) return;
    lastFetchedAtRef.current = 0;
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void load();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [teacherId, load]);

  useEffect(() => {
    if (!teacherId) return;
    const onFocus = () => {
      if (Date.now() - lastFetchedAtRef.current < FOCUS_REFETCH_COOLDOWN_MS) {
        return;
      }
      void load();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [teacherId, load]);

  const loading = Boolean(teacherId && loadedTeacherId !== teacherId);

  return { data, loading, error, refetch: load };
}
