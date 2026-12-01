import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Anchor,
  BookOpen,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  Edit2,
  Heart,
  Layers,
  Plus,
  Save,
  Shield,
  Swords,
  Trash2,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Dialog,
  EmptyState,
  Field,
  PageHeader,
  Select,
  Skeleton,
  useToast,
} from "../ui";
import ConfirmModal from "../common/ConfirmModal";
import { DEFENSE_OPTION_PRESETS } from "../../domain/vocabBattle/modeRegistry";
import { useVocabLists } from "../../hooks/useVocabLists";
import type { VocabListRecord } from "../../domain/vocabBattle/types";
import type { VocabListInput } from "../../schemas/vocabBattle";
import VocabListEditorDialog from "./vocabBattle/VocabListEditorDialog";

const TRAVEL_TIME_PRESETS = [8, 12, 15, 20, 25] as const;
const SHIP_HEALTH_PRESETS = [3, 5, 7, 10] as const;

export interface VocabBattleManagerProps {
  appState: {
    currentUser?: {
      id: string;
      school_id?: string | null;
      name?: string | null;
    } | null;
  };
}

export default function VocabBattleManager({ appState }: VocabBattleManagerProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const teacher = appState?.currentUser;

  const {
    myLists,
    schoolLists,
    settings,
    setSettings,
    isSettingsDirty,
    loading,
    savingSettings,
    mutatingList,
    error,
    reload,
    saveSettings,
    createList,
    editList,
    removeList,
    importFromSchool,
  } = useVocabLists(teacher?.id, teacher?.school_id);

  const [activeTab, setActiveTab] = useState<"mine" | "school">("mine");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingList, setEditingList] = useState<VocabListRecord | null>(null);
  const [previewList, setPreviewList] = useState<VocabListRecord | null>(null);
  const [deletingList, setDeletingList] = useState<VocabListRecord | null>(null);
  const [importingId, setImportingId] = useState<string | null>(null);

  const handleSaveSettings = async () => {
    try {
      await saveSettings();
      toast.success(
        t("vocabBattle.teacher.settingsSaved", "Vocab Battle settings saved for your class!"),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errors.somethingWentWrong"));
    }
  };

  const handleSetActiveList = async (listId: string | null) => {
    try {
      await saveSettings({ active_vocab_list_id: listId });
      toast.success(
        listId
          ? t("vocabBattle.teacher.activeListUpdated", "Active Vocab Battle list updated!")
          : t("vocabBattle.teacher.activeListCleared", "All vocabulary lists are now inactive."),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errors.somethingWentWrong"));
    }
  };

  const handleSaveList = async (input: VocabListInput, setActiveImmediately: boolean) => {
    if (editingList) {
      await editList(editingList.id, input);
      toast.success(t("vocabBattle.teacher.listUpdated", "Vocabulary list updated."));
    } else {
      await createList(input, setActiveImmediately);
      toast.success(t("vocabBattle.teacher.listCreated", "Vocabulary list created."));
    }
    setEditorOpen(false);
    setEditingList(null);
  };

  const handleConfirmDelete = async () => {
    if (!deletingList) return;
    try {
      await removeList(deletingList.id);
      toast.success(t("vocabBattle.teacher.listDeleted", "Vocabulary list deleted."));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errors.somethingWentWrong"));
    } finally {
      setDeletingList(null);
    }
  };

  const handleImportShared = async (list: VocabListRecord) => {
    setImportingId(list.id);
    try {
      await importFromSchool(list);
      toast.success(
        t("vocabBattle.teacher.listImported", "Imported a copy into My Vocabulary Lists!"),
      );
      setActiveTab("mine");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errors.somethingWentWrong"));
    } finally {
      setImportingId(null);
    }
  };

  const activeListObj = myLists.find((l) => l.id === settings.active_vocab_list_id) ?? null;

  return (
    <div className="min-h-screen bg-canvas">
      <PageHeader
        title={t("vocabBattle.teacher.pageTitle", "Vocab Battle Setup")}
        description={t(
          "vocabBattle.teacher.pageDesc",
          "Configure your active Battleship class settings and manage Japanese–English word lists.",
        )}
        actions={
          <Button
            onClick={() => {
              setEditingList(null);
              setEditorOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t("vocabBattle.teacher.newList", "New vocab list")}
          </Button>
        }
      />

      <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
        {error && (
          <Card className="border-danger-600/40">
            <CardBody className="flex items-center justify-between gap-4">
              <p className="text-sm font-medium text-danger-600">{error}</p>
              <Button size="sm" variant="secondary" onClick={reload}>
                {t("common.refresh")}
              </Button>
            </CardBody>
          </Card>
        )}

        {/* Active Class Configuration Card */}
        <Card className="border-brand-200">
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                <Swords className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-ink">
                  {t("vocabBattle.teacher.activeConfigTitle", "Active Class Battle Settings")}
                </h2>
                <p className="text-xs text-ink-muted">
                  {t(
                    "vocabBattle.teacher.activeConfigDesc",
                    "Your students automatically play with this list and rule set when creating a Vocab Battle.",
                  )}
                </p>
              </div>
            </div>

            {activeListObj ? (
              <Badge variant="success">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t("vocabBattle.teacher.readyForClass", "Ready for students")}
              </Badge>
            ) : (
              <Badge variant="warning">
                {t("vocabBattle.teacher.noActiveListBadge", "Select a vocab list")}
              </Badge>
            )}
          </CardHeader>

          <CardBody className="space-y-5">
            {loading ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  {/* Active Vocab List Picker */}
                  <Field
                    label={t("vocabBattle.teacher.activeListLabel", "Active vocabulary list")}
                    hint={t(
                      "vocabBattle.teacher.activeListHint",
                      "Pick which list your students battle with right now.",
                    )}
                  >
                    <Select
                      value={settings.active_vocab_list_id ?? ""}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          active_vocab_list_id: e.target.value || null,
                        }))
                      }
                    >
                      <option value="">
                        {t("vocabBattle.teacher.selectListOption", "— None (all lists inactive) —")}
                      </option>
                      {myLists.map((list) => (
                        <option key={list.id} value={list.id}>
                          {list.title} ({list.items.length} words)
                        </option>
                      ))}
                    </Select>
                  </Field>

                  {/* Defense Option Count */}
                  <Field
                    label={t(
                      "vocabBattle.teacher.defenseOptionsLabel",
                      "Defense English options shown per torpedo",
                    )}
                    hint={t(
                      "vocabBattle.teacher.defenseOptionsHint",
                      "Limits overwhelming 50-word lists to a focused challenge subset (1 correct + shuffled distractors).",
                    )}
                  >
                    <div className="flex flex-wrap gap-2">
                      {DEFENSE_OPTION_PRESETS.map((count) => {
                        const selected = settings.defense_option_count === count;
                        return (
                          <button
                            key={count}
                            type="button"
                            onClick={() =>
                              setSettings((prev) => ({ ...prev, defense_option_count: count }))
                            }
                            className={`rounded-lg border px-3.5 py-2 text-sm font-semibold transition-colors ${
                              selected
                                ? "border-brand-600 bg-brand-600 text-white shadow-sm"
                                : "border-line bg-surface text-ink hover:bg-surface-muted"
                            }`}
                          >
                            {count === 0
                              ? t("vocabBattle.teacher.allWordsOption", "All")
                              : t("vocabBattle.teacher.choiceCountOption", {
                                  count,
                                  defaultValue: "{{count}} words",
                                })}
                          </button>
                        );
                      })}
                    </div>
                  </Field>
                </div>

                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  {/* Torpedo Travel Time */}
                  <div className="rounded-xl border border-line bg-surface-muted/40 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
                        <Clock className="h-4 w-4 text-brand-600" aria-hidden="true" />
                        {t("vocabBattle.teacher.torpedoTimeLabel", "Torpedo travel time")}
                      </span>
                      <Badge variant="brand">{settings.torpedo_travel_seconds}s</Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {TRAVEL_TIME_PRESETS.map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() =>
                            setSettings((prev) => ({ ...prev, torpedo_travel_seconds: sec }))
                          }
                          className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                            settings.torpedo_travel_seconds === sec
                              ? "border-brand-600 bg-brand-50 text-brand-700"
                              : "border-line bg-surface text-ink-muted hover:text-ink"
                          }`}
                        >
                          {sec}s
                        </button>
                      ))}
                      <input
                        type="number"
                        min={4}
                        max={45}
                        value={settings.torpedo_travel_seconds}
                        onChange={(e) => {
                          const v = Math.max(4, Math.min(45, Number(e.target.value) || 12));
                          setSettings((prev) => ({ ...prev, torpedo_travel_seconds: v }));
                        }}
                        aria-label={t("vocabBattle.teacher.torpedoTimeLabel", "Torpedo travel time")}
                        className="w-20 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-center text-xs font-semibold text-ink"
                      />
                    </div>
                  </div>

                  {/* Ship Health */}
                  <div className="rounded-xl border border-line bg-surface-muted/40 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
                        <Heart className="h-4 w-4 text-danger-600" aria-hidden="true" />
                        {t("vocabBattle.teacher.shipHealthLabel", "Ship health (HP)")}
                      </span>
                      <Badge variant="neutral">{settings.ship_health} HP</Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {SHIP_HEALTH_PRESETS.map((hp) => (
                        <button
                          key={hp}
                          type="button"
                          onClick={() => setSettings((prev) => ({ ...prev, ship_health: hp }))}
                          className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                            settings.ship_health === hp
                              ? "border-brand-600 bg-brand-50 text-brand-700"
                              : "border-line bg-surface text-ink-muted hover:text-ink"
                          }`}
                        >
                          {hp} HP
                        </button>
                      ))}
                      <input
                        type="number"
                        min={1}
                        max={15}
                        value={settings.ship_health}
                        onChange={(e) => {
                          const v = Math.max(1, Math.min(15, Number(e.target.value) || 5));
                          setSettings((prev) => ({ ...prev, ship_health: v }));
                        }}
                        aria-label={t("vocabBattle.teacher.shipHealthLabel", "Ship health (HP)")}
                        className="w-20 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-center text-xs font-semibold text-ink"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-1">
                  <Button
                    loading={savingSettings}
                    disabled={!isSettingsDirty && Boolean(activeListObj)}
                    onClick={handleSaveSettings}
                  >
                    <Save className="h-4 w-4" aria-hidden="true" />
                    {t("vocabBattle.teacher.saveSettings", "Save class settings")}
                  </Button>
                </div>
              </>
            )}
          </CardBody>
        </Card>

        {/* Tabs: My Vocab Lists vs School Shared Library */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("mine")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                activeTab === "mine"
                  ? "bg-brand-600 text-white shadow-sm"
                  : "border border-line bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink"
              }`}
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              {t("vocabBattle.teacher.myListsTab", "My vocabulary lists")} ({myLists.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("school")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                activeTab === "school"
                  ? "bg-brand-600 text-white shadow-sm"
                  : "border border-line bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink"
              }`}
            >
              <Building2 className="h-4 w-4" aria-hidden="true" />
              {t("vocabBattle.teacher.schoolLibraryTab", "School shared lists")} ({schoolLists.length})
            </button>
          </div>
        </div>

        {/* Vocab Lists Grid */}
        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <Card key={idx}>
                <CardBody className="space-y-3">
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-9 w-full" />
                </CardBody>
              </Card>
            ))}
          </div>
        ) : activeTab === "mine" ? (
          myLists.length === 0 ? (
            <EmptyState
              icon={<Anchor className="h-6 w-6" aria-hidden="true" />}
              title={t("vocabBattle.teacher.noListsTitle", "No vocabulary lists yet")}
              description={t(
                "vocabBattle.teacher.noListsDesc",
                "Create a Japanese–English word list manually or import a 2-column CSV to launch Vocab Battle.",
              )}
              primaryAction={{
                label: t("vocabBattle.teacher.createFirstList", "Create first vocab list"),
                onClick: () => {
                  setEditingList(null);
                  setEditorOpen(true);
                },
              }}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {myLists.map((list) => {
                const isActive = settings.active_vocab_list_id === list.id;
                return (
                  <Card
                    key={list.id}
                    className={isActive ? "border-brand-500 ring-1 ring-brand-500/30" : ""}
                  >
                    <CardBody className="flex h-full flex-col justify-between gap-4">
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-base font-bold text-ink line-clamp-2">{list.title}</h3>
                          {isActive && (
                            <Badge variant="success" className="shrink-0">
                              {t("vocabBattle.teacher.activeBadge", "Active")}
                            </Badge>
                          )}
                        </div>
                        {list.description && (
                          <p className="text-xs text-ink-muted line-clamp-2">{list.description}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <Badge variant="brand">
                            <Layers className="h-3 w-3" aria-hidden="true" />
                            {list.items.length} {t("vocabBattle.wordsLabel", "words")}
                          </Badge>
                          {list.is_shared_school && (
                            <Badge variant="neutral">
                              <Building2 className="h-3 w-3" aria-hidden="true" />
                              {t("vocabBattle.teacher.sharedBadge", "Shared")}
                            </Badge>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                        {isActive ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={savingSettings}
                            onClick={() => handleSetActiveList(null)}
                          >
                            {t("vocabBattle.teacher.setInactive", "Set inactive")}
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="primary"
                            loading={savingSettings}
                            onClick={() => handleSetActiveList(list.id)}
                          >
                            {t("vocabBattle.teacher.setActive", "Set active")}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setPreviewList(list)}
                        >
                          {t("vocabBattle.teacher.preview", "Preview")}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setEditingList(list);
                            setEditorOpen(true);
                          }}
                        >
                          <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {t("common.edit")}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDeletingList(list)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-danger-600" aria-hidden="true" />
                        </Button>
                      </div>
                    </CardBody>
                  </Card>
                );
              })}
            </div>
          )
        ) : schoolLists.length === 0 ? (
          <EmptyState
            icon={<Shield className="h-6 w-6" aria-hidden="true" />}
            title={t("vocabBattle.teacher.noSchoolListsTitle", "No shared school lists yet")}
            description={t(
              "vocabBattle.teacher.noSchoolListsDesc",
              "When teachers in your school toggle Share with School on a vocab list, it appears here.",
            )}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {schoolLists.map((list) => (
              <Card key={list.id}>
                <CardBody className="flex h-full flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <h3 className="text-base font-bold text-ink line-clamp-2">{list.title}</h3>
                    {list.author_name && (
                      <p className="text-xs text-ink-muted">
                        {t("vocabBattle.teacher.byAuthor", {
                          name: list.author_name,
                          defaultValue: "By {{name}}",
                        })}
                      </p>
                    )}
                    <Badge variant="brand">
                      <Layers className="h-3 w-3" aria-hidden="true" />
                      {list.items.length} {t("vocabBattle.wordsLabel", "words")}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2 border-t border-line pt-3">
                    <Button size="sm" variant="secondary" onClick={() => setPreviewList(list)}>
                      {t("vocabBattle.teacher.preview", "Preview")}
                    </Button>
                    <Button
                      size="sm"
                      loading={importingId === list.id}
                      onClick={() => handleImportShared(list)}
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("vocabBattle.teacher.importCopy", "Import copy")}
                    </Button>
                  </div>
                </CardBody>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Dialog */}
      <VocabListEditorDialog
        open={editorOpen}
        onClose={() => {
          setEditorOpen(false);
          setEditingList(null);
        }}
        editingList={editingList}
        saving={mutatingList}
        onSave={handleSaveList}
      />

      {/* Preview Word Pairs Dialog */}
      <Dialog
        open={Boolean(previewList)}
        onClose={() => setPreviewList(null)}
        title={previewList?.title ?? ""}
        description={
          previewList
            ? `${previewList.items.length} ${t("vocabBattle.wordsLabel", "words")}`
            : undefined
        }
        size="lg"
        footer={
          <Button variant="secondary" onClick={() => setPreviewList(null)}>
            {t("common.close")}
          </Button>
        }
      >
        {previewList && (
          <div className="max-h-96 overflow-y-auto rounded-lg border border-line">
            <table className="w-full text-sm">
              <thead className="border-b border-line bg-surface-muted/70 text-xs uppercase text-ink-muted">
                <tr>
                  <th className="px-4 py-2 text-left">#</th>
                  <th className="px-4 py-2 text-left">
                    {t("vocabBattle.editor.japaneseCol", "Japanese")}
                  </th>
                  <th className="px-4 py-2 text-left">
                    {t("vocabBattle.editor.englishCol", "English")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {previewList.items.map((pair, idx) => (
                  <tr key={pair.id}>
                    <td className="px-4 py-2 text-xs text-ink-muted">{idx + 1}</td>
                    <td className="px-4 py-2 font-medium text-ink">{pair.ja}</td>
                    <td className="px-4 py-2 text-ink-muted">{pair.en}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Dialog>

      <ConfirmModal
        isOpen={Boolean(deletingList)}
        title={t("vocabBattle.teacher.deleteConfirmTitle", "Delete vocabulary list?")}
        message={t("vocabBattle.teacher.deleteConfirmMessage", {
          title: deletingList?.title ?? "",
          defaultValue: "Are you sure you want to delete \"{{title}}\"? Past match reports will remain intact.",
        })}
        confirmText={t("common.delete")}
        cancelText={t("common.cancel")}
        confirmStyle="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingList(null)}
      />
    </div>
  );
}
