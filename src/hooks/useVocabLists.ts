import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createVocabList,
  deleteVocabList,
  fetchSchoolSharedVocabLists,
  fetchTeacherBattleSettings,
  fetchTeacherVocabLists,
  importSharedVocabList,
  updateVocabList,
  upsertTeacherBattleSettings,
} from "../infrastructure/vocabBattleRepository";
import { queryKeys } from "../infrastructure/queryClient";
import { broadcastTeacherBattleSettingsChanged } from "../infrastructure/vocabBattleRealtime";
import type {
  StudyModeId,
  TeacherBattleSettingsRecord,
  VocabListRecord,
} from "../domain/vocabBattle/types";
import type { VocabListInput } from "../schemas/vocabBattle";

export interface TeacherBattleSettingsFormState {
  active_vocab_list_id: string | null;
  game_mode: StudyModeId;
  torpedo_travel_seconds: number;
  ship_health: number;
  defense_option_count: number;
}

interface VocabListsQueryData {
  own: VocabListRecord[];
  shared: VocabListRecord[];
  settings: TeacherBattleSettingsFormState;
}

const DEFAULT_SETTINGS: TeacherBattleSettingsFormState = {
  active_vocab_list_id: null,
  game_mode: "battleship",
  torpedo_travel_seconds: 12,
  ship_health: 5,
  defense_option_count: 12,
};

const EMPTY_VOCAB_LISTS: VocabListRecord[] = [];

function normalizeSettingsRecord(
  record: TeacherBattleSettingsRecord | null,
): TeacherBattleSettingsFormState {
  if (!record) return DEFAULT_SETTINGS;
  return {
    active_vocab_list_id: record.active_vocab_list_id,
    game_mode: record.game_mode,
    torpedo_travel_seconds: record.torpedo_travel_seconds,
    ship_health: record.ship_health,
    defense_option_count: record.defense_option_count,
  };
}

/** Loads and mutates teacher vocab lists and Vocab Battle settings via TanStack Query. */
export function useVocabLists(teacherId: string | undefined, schoolId: string | null | undefined) {
  const queryClient = useQueryClient();
  const queryKey = useMemo(
    () => queryKeys.vocabLists(teacherId, schoolId),
    [teacherId, schoolId],
  );

  const [settings, setSettings] = useState<TeacherBattleSettingsFormState>(DEFAULT_SETTINGS);
  const [syncedServerSettings, setSyncedServerSettings] =
    useState<TeacherBattleSettingsFormState | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [mutatingList, setMutatingList] = useState(false);

  const query = useQuery<VocabListsQueryData>({
    queryKey,
    enabled: Boolean(teacherId),
    staleTime: 60_000,
    queryFn: async () => {
      const [own, shared, currentSettings] = await Promise.all([
        fetchTeacherVocabLists(teacherId!),
        fetchSchoolSharedVocabLists(schoolId, teacherId!),
        fetchTeacherBattleSettings(teacherId!),
      ]);
      return {
        own,
        shared,
        settings: normalizeSettingsRecord(currentSettings),
      };
    },
  });

  if (query.data && query.data.settings !== syncedServerSettings) {
    setSyncedServerSettings(query.data.settings);
    setSettings(query.data.settings);
  }

  const myLists = query.data?.own ?? EMPTY_VOCAB_LISTS;
  const schoolLists = query.data?.shared ?? EMPTY_VOCAB_LISTS;
  const savedSettings = query.data?.settings ?? DEFAULT_SETTINGS;

  const reload = useCallback(async () => {
    await query.refetch();
  }, [query]);

  const saveSettings = useCallback(
    async (
      nextOverride?: Partial<TeacherBattleSettingsFormState>,
    ): Promise<TeacherBattleSettingsRecord | null> => {
      if (!teacherId) return null;
      const merged: TeacherBattleSettingsFormState = {
        ...settings,
        ...nextOverride,
      };
      setSavingSettings(true);
      try {
        const record = await upsertTeacherBattleSettings(teacherId, merged);
        const normalized = normalizeSettingsRecord(record);
        setSettings(normalized);
        setSyncedServerSettings(normalized);
        queryClient.setQueryData<VocabListsQueryData>(queryKey, (prev) =>
          prev
            ? { ...prev, settings: normalized }
            : { own: [], shared: [], settings: normalized },
        );
        return record;
      } finally {
        setSavingSettings(false);
      }
    },
    [teacherId, settings, queryClient, queryKey],
  );

  const createList = useCallback(
    async (input: VocabListInput, setActiveImmediately = false): Promise<VocabListRecord | null> => {
      if (!teacherId) return null;
      setMutatingList(true);
      try {
        const created = await createVocabList({
          teacherId,
          schoolId: schoolId ?? null,
          input,
        });
        queryClient.setQueryData<VocabListsQueryData>(queryKey, (prev) =>
          prev
            ? { ...prev, own: [created, ...prev.own] }
            : { own: [created], shared: [], settings: DEFAULT_SETTINGS },
        );

        if (setActiveImmediately || !settings.active_vocab_list_id) {
          await saveSettings({ active_vocab_list_id: created.id });
        }
        return created;
      } finally {
        setMutatingList(false);
      }
    },
    [teacherId, schoolId, settings.active_vocab_list_id, saveSettings, queryClient, queryKey],
  );

  const editList = useCallback(
    async (listId: string, input: VocabListInput): Promise<VocabListRecord> => {
      setMutatingList(true);
      try {
        const updated = await updateVocabList({ listId, input });
        queryClient.setQueryData<VocabListsQueryData>(queryKey, (prev) =>
          prev
            ? {
                ...prev,
                own: prev.own.map((item) => (item.id === listId ? updated : item)),
              }
            : prev,
        );
        if (teacherId && settings.active_vocab_list_id === listId) {
          void broadcastTeacherBattleSettingsChanged(teacherId);
        }
        return updated;
      } finally {
        setMutatingList(false);
      }
    },
    [teacherId, settings.active_vocab_list_id, queryClient, queryKey],
  );

  const removeList = useCallback(
    async (listId: string): Promise<void> => {
      setMutatingList(true);
      try {
        await deleteVocabList(listId);
        const clearedActive = settings.active_vocab_list_id === listId;
        if (clearedActive) {
          setSettings((prev) => ({ ...prev, active_vocab_list_id: null }));
        }
        queryClient.setQueryData<VocabListsQueryData>(queryKey, (prev) => {
          if (!prev) return prev;
          const nextSettings =
            prev.settings.active_vocab_list_id === listId
              ? { ...prev.settings, active_vocab_list_id: null }
              : prev.settings;
          return {
            ...prev,
            own: prev.own.filter((item) => item.id !== listId),
            settings: nextSettings,
          };
        });
        if (clearedActive && teacherId) {
          void broadcastTeacherBattleSettingsChanged(teacherId);
        }
      } finally {
        setMutatingList(false);
      }
    },
    [teacherId, settings.active_vocab_list_id, queryClient, queryKey],
  );

  const importFromSchool = useCallback(
    async (sourceList: VocabListRecord): Promise<VocabListRecord | null> => {
      if (!teacherId) return null;
      setMutatingList(true);
      try {
        const cloned = await importSharedVocabList({
          sourceList,
          teacherId,
          schoolId: schoolId ?? null,
        });
        queryClient.setQueryData<VocabListsQueryData>(queryKey, (prev) =>
          prev
            ? { ...prev, own: [cloned, ...prev.own] }
            : { own: [cloned], shared: [], settings: DEFAULT_SETTINGS },
        );
        return cloned;
      } finally {
        setMutatingList(false);
      }
    },
    [teacherId, schoolId, queryClient, queryKey],
  );

  const isSettingsDirty =
    settings.active_vocab_list_id !== savedSettings.active_vocab_list_id ||
    settings.torpedo_travel_seconds !== savedSettings.torpedo_travel_seconds ||
    settings.ship_health !== savedSettings.ship_health ||
    settings.defense_option_count !== savedSettings.defense_option_count;

  const error = query.error
    ? query.error instanceof Error
      ? query.error.message
      : "Failed to load Vocab Battle data."
    : null;

  return {
    myLists,
    schoolLists,
    settings,
    setSettings,
    savedSettings,
    isSettingsDirty,
    loading: Boolean(teacherId) && query.isPending,
    savingSettings,
    mutatingList,
    error,
    reload,
    saveSettings,
    createList,
    editList,
    removeList,
    importFromSchool,
  };
}
