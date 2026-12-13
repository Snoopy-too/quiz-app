import { useCallback, useEffect, useRef, useState } from "react";
import { fetchStudentDashboardSummary } from "../infrastructure/dashboardRepository";
import type { StudentDashboardSummary } from "../schemas/dashboard";

const FOCUS_REFETCH_COOLDOWN_MS = 30_000;

export function useStudentDashboard(studentId: string | undefined, enabled = true) {
  const activeKey = studentId && enabled ? studentId : null;
  const [data, setData] = useState<StudentDashboardSummary | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lastFetchedAtRef = useRef<number>(0);

  const load = useCallback(async () => {
    if (!studentId || !enabled) {
      return;
    }

    lastFetchedAtRef.current = Date.now();
    try {
      setError(null);
      const summary = await fetchStudentDashboardSummary(studentId);
      setData(summary);
      lastFetchedAtRef.current = Date.now();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load student dashboard");
    } finally {
      setLoadedKey(studentId);
    }
  }, [studentId, enabled]);

  useEffect(() => {
    if (!activeKey) return;
    lastFetchedAtRef.current = 0;
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void load();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [activeKey, load]);

  useEffect(() => {
    if (!studentId || !enabled) return;
    const onFocus = () => {
      if (Date.now() - lastFetchedAtRef.current < FOCUS_REFETCH_COOLDOWN_MS) {
        return;
      }
      void load();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [studentId, enabled, load]);

  const dismissActiveSession = useCallback(() => {
    setData((prev) => (prev ? { ...prev, activeSession: null } : prev));
  }, []);

  const loading = Boolean(activeKey && loadedKey !== activeKey);

  return { data, loading, error, refetch: load, dismissActiveSession };
}
