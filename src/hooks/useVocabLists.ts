import { useCallback, useEffect, useState } from "react";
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

const DEFAULT_SETTINGS: TeacherBattleSettingsFormState = {
  active_vocab_list_id: null,
  game_mode: "battleship",
  torpedo_travel_seconds: 12,
  ship_health: 5,
  defense_option_count: 12,
};

export function useVocabLists(teacherId: string | undefined, schoolId: string | null | undefined) {
  const [myLists, setMyLists] = useState<VocabListRecord[]>([]);
  const [schoolLists, setSchoolLists] = useState<VocabListRecord[]>([]);
  const [settings, setSettings] = useState<TeacherBattleSettingsFormState>(DEFAULT_SETTINGS);
  const [savedSettings, setSavedSettings] =
    useState<TeacherBattleSettingsFormState>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [mutatingList, setMutatingList] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!teacherId) return;
    setLoading(true);
    setError(null);
    try {
      const [own, shared, currentSettings] = await Promise.all([
        fetchTeacherVocabLists(teacherId),
        fetchSchoolSharedVocabLists(schoolId, teacherId),
        fetchTeacherBattleSettings(teacherId),
      ]);
      setMyLists(own);
      setSchoolLists(shared);

      const resolved: TeacherBattleSettingsFormState = currentSettings
        ? {
            active_vocab_list_id: currentSettings.active_vocab_list_id,
            game_mode: currentSettings.game_mode,
            torpedo_travel_seconds: currentSettings.torpedo_travel_seconds,
            ship_health: currentSettings.ship_health,
            defense_option_count: currentSettings.defense_option_count,
          }
        : DEFAULT_SETTINGS;
      setSettings(resolved);
      setSavedSettings(resolved);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Vocab Battle data.");
    } finally {
      setLoading(false);
    }
  }, [teacherId, schoolId]);

  useEffect(() => {
    if (!teacherId) return;
    let cancelled = false;

    const run = async () => {
      try {
        const [own, shared, currentSettings] = await Promise.all([
          fetchTeacherVocabLists(teacherId),
          fetchSchoolSharedVocabLists(schoolId, teacherId),
          fetchTeacherBattleSettings(teacherId),
        ]);
        if (cancelled) return;
        setMyLists(own);
        setSchoolLists(shared);

        const resolved: TeacherBattleSettingsFormState = currentSettings
          ? {
              active_vocab_list_id: currentSettings.active_vocab_list_id,
              game_mode: currentSettings.game_mode,
              torpedo_travel_seconds: currentSettings.torpedo_travel_seconds,
              ship_health: currentSettings.ship_health,
              defense_option_count: currentSettings.defense_option_count,
            }
          : DEFAULT_SETTINGS;
        setSettings(resolved);
        setSavedSettings(resolved);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load Vocab Battle data.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [teacherId, schoolId]);

  const saveSettings = useCallback(
    async (nextOverride?: Partial<TeacherBattleSettingsFormState>): Promise<TeacherBattleSettingsRecord | null> => {
      if (!teacherId) return null;
      const merged: TeacherBattleSettingsFormState = {
        ...settings,
        ...nextOverride,
      };
      setSavingSettings(true);
      try {
        const record = await upsertTeacherBattleSettings(teacherId, merged);
        const normalized: TeacherBattleSettingsFormState = {
          active_vocab_list_id: record.active_vocab_list_id,
          game_mode: record.game_mode,
          torpedo_travel_seconds: record.torpedo_travel_seconds,
          ship_health: record.ship_health,
          defense_option_count: record.defense_option_count,
        };
        setSettings(normalized);
        setSavedSettings(normalized);
        return record;
      } finally {
        setSavingSettings(false);
      }
    },
    [teacherId, settings],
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
        setMyLists((prev) => [created, ...prev]);

        if (setActiveImmediately || !settings.active_vocab_list_id) {
          await saveSettings({ active_vocab_list_id: created.id });
        }
        return created;
      } finally {
        setMutatingList(false);
      }
    },
    [teacherId, schoolId, settings.active_vocab_list_id, saveSettings],
  );

  const editList = useCallback(
    async (listId: string, input: VocabListInput): Promise<VocabListRecord> => {
      setMutatingList(true);
      try {
        const updated = await updateVocabList({ listId, input });
        setMyLists((prev) => prev.map((item) => (item.id === listId ? updated : item)));
        if (teacherId && settings.active_vocab_list_id === listId) {
          void broadcastTeacherBattleSettingsChanged(teacherId);
        }
        return updated;
      } finally {
        setMutatingList(false);
      }
    },
    [teacherId, settings.active_vocab_list_id],
  );

  const removeList = useCallback(
    async (listId: string): Promise<void> => {
      setMutatingList(true);
      try {
        await deleteVocabList(listId);
        setMyLists((prev) => prev.filter((item) => item.id !== listId));
        if (settings.active_vocab_list_id === listId) {
          setSettings((prev) => ({ ...prev, active_vocab_list_id: null }));
          setSavedSettings((prev) => ({ ...prev, active_vocab_list_id: null }));
          if (teacherId) {
            void broadcastTeacherBattleSettingsChanged(teacherId);
          }
        }
      } finally {
        setMutatingList(false);
      }
    },
    [teacherId, settings.active_vocab_list_id],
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
        setMyLists((prev) => [cloned, ...prev]);
        return cloned;
      } finally {
        setMutatingList(false);
      }
    },
    [teacherId, schoolId],
  );

  const isSettingsDirty =
    settings.active_vocab_list_id !== savedSettings.active_vocab_list_id ||
    settings.torpedo_travel_seconds !== savedSettings.torpedo_travel_seconds ||
    settings.ship_health !== savedSettings.ship_health ||
    settings.defense_option_count !== savedSettings.defense_option_count;

  return {
    myLists,
    schoolLists,
    settings,
    setSettings,
    savedSettings,
    isSettingsDirty,
    loading,
    savingSettings,
    mutatingList,
    error,
    reload: loadAll,
    saveSettings,
    createList,
    editList,
    removeList,
    importFromSchool,
  };
}
