import type { StudyModeDefinition, StudyModeId } from "./types";

export const DEFENSE_OPTION_PRESETS = [6, 8, 10, 12, 14, 0] as const;

export const STUDY_MODES: Record<StudyModeId, StudyModeDefinition> = {
  battleship: {
    id: "battleship",
    titleKey: "vocabBattle.modes.battleship.title",
    descriptionKey: "vocabBattle.modes.battleship.description",
    defaultTorpedoTravelSeconds: 12,
    defaultShipHealth: 5,
    defaultDefenseOptionCount: 12,
    defenseOptionPresets: DEFENSE_OPTION_PRESETS,
  },
};

export function getStudyMode(modeId: StudyModeId = "battleship"): StudyModeDefinition {
  return STUDY_MODES[modeId] ?? STUDY_MODES.battleship;
}
