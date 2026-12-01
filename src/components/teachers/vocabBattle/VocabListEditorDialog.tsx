import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, FileSpreadsheet, Plus, RefreshCw, Trash2, Upload } from "lucide-react";
import {
  Badge,
  Button,
  Dialog,
  Field,
  IconButton,
  Input,
  Textarea,
} from "../../ui";
import {
  createPairId,
  generateVocabCsvTemplate,
  parseVocabCsv,
} from "../../../domain/vocabBattle/csvParser";
import type { VocabListRecord } from "../../../domain/vocabBattle/types";
import {
  MAX_VOCAB_PAIRS_PER_LIST,
  VocabListInputSchema,
  type VocabListInput,
  type VocabPair,
} from "../../../schemas/vocabBattle";

export interface VocabListEditorDialogProps {
  open: boolean;
  onClose: () => void;
  editingList: VocabListRecord | null;
  saving: boolean;
  onSave: (input: VocabListInput, setActiveImmediately: boolean) => Promise<void>;
}

function createEmptyRow(index: number): VocabPair {
  return {
    id: createPairId(index),
    ja: "",
    en: "",
  };
}

interface InnerFormProps {
  editingList: VocabListRecord | null;
  saving: boolean;
  onSave: (input: VocabListInput, setActiveImmediately: boolean) => Promise<void>;
}

function VocabListEditorForm({ editingList, saving, onSave }: InnerFormProps) {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState(() => editingList?.title ?? "");
  const [description, setDescription] = useState(() => editingList?.description ?? "");
  const [isSharedSchool, setIsSharedSchool] = useState(
    () => editingList?.is_shared_school ?? false,
  );
  const [setActiveAfterCreate, setSetActiveAfterCreate] = useState(() => !editingList);
  const [items, setItems] = useState<VocabPair[]>(() => {
    if (editingList && editingList.items.length > 0) {
      return editingList.items.map((item) => ({ ...item }));
    }
    return [createEmptyRow(0), createEmptyRow(1), createEmptyRow(2)];
  });
  const [entryMode, setEntryMode] = useState<"manual" | "csv">("manual");
  const [csvText, setCsvText] = useState("");
  const [swapColumns, setSwapColumns] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const parsedCsv = parseVocabCsv(csvText, {
    swapColumns,
    maxItems: MAX_VOCAB_PAIRS_PER_LIST,
  });

  const handleCsvFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setCsvText(text);
      if (!title.trim()) {
        const derived = file.name
          .replace(/\.(csv|tsv|txt)$/i, "")
          .replace(/[_-]+/g, " ")
          .trim();
        if (derived) setTitle(derived);
      }
    } catch {
      setFormError(t("vocabBattle.editor.csvReadError", "Could not read the selected file."));
    } finally {
      e.target.value = "";
    }
  };

  const handleApplyCsv = (mode: "replace" | "append") => {
    if (parsedCsv.items.length === 0) {
      setFormError(
        t("vocabBattle.editor.csvNoValidRows", "No valid Japanese–English pairs were found."),
      );
      return;
    }

    setFormError(null);
    if (mode === "replace") {
      setItems(parsedCsv.items);
    } else {
      const existingNonEmpty = items.filter((r) => r.ja.trim() || r.en.trim());
      const merged = [...existingNonEmpty, ...parsedCsv.items].slice(0, MAX_VOCAB_PAIRS_PER_LIST);
      setItems(merged);
    }
    setEntryMode("manual");
  };

  const handleDownloadTemplate = () => {
    const csv = generateVocabCsvTemplate();
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "vocab_battle_template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleUpdateRow = (index: number, field: "ja" | "en", value: string) => {
    setItems((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row)),
    );
  };

  const handleAddRow = () => {
    if (items.length >= MAX_VOCAB_PAIRS_PER_LIST) return;
    setItems((prev) => [...prev, createEmptyRow(prev.length)]);
  };

  const handleRemoveRow = (index: number) => {
    setItems((prev) => {
      const next = prev.filter((_, idx) => idx !== index);
      return next.length > 0 ? next : [createEmptyRow(0)];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanedItems = items
      .map((row, idx) => ({
        id: row.id || createPairId(idx),
        ja: row.ja.trim(),
        en: row.en.trim(),
      }))
      .filter((row) => row.ja.length > 0 || row.en.length > 0);

    const finalItems =
      cleanedItems.length > 0
        ? cleanedItems
        : entryMode === "csv" && parsedCsv.items.length > 0
          ? parsedCsv.items
          : cleanedItems;

    const parsed = VocabListInputSchema.safeParse({
      title: title.trim(),
      description: description.trim(),
      is_shared_school: isSharedSchool,
      items: finalItems,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? t("errors.somethingWentWrong"));
      return;
    }

    try {
      await onSave(parsed.data, !editingList && setActiveAfterCreate);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t("errors.somethingWentWrong"));
    }
  };

  const filledCount = items.filter((r) => r.ja.trim() && r.en.trim()).length;
  const displayWordCount =
    filledCount > 0 ? filledCount : entryMode === "csv" ? parsedCsv.items.length : 0;

  return (
    <form id="vocab-list-editor-form" onSubmit={handleSubmit} className="space-y-5">
      {formError && (
        <div className="rounded-lg border border-danger-600/40 bg-danger-600/10 px-3.5 py-2.5 text-sm font-medium text-danger-600">
          {formError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t("vocabBattle.editor.listTitleLabel", "List title")} required>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t("vocabBattle.editor.listTitlePlaceholder", "e.g., Unit 4 Verbs")}
            maxLength={200}
            disabled={saving}
          />
        </Field>

        <Field label={t("vocabBattle.editor.descriptionLabel", "Notes (optional)")}>
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t("vocabBattle.editor.descriptionPlaceholder", "Class or textbook unit")}
            maxLength={400}
            disabled={saving}
          />
        </Field>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-muted/60 px-4 py-3">
        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-ink">
          <input
            type="checkbox"
            checked={isSharedSchool}
            onChange={(e) => setIsSharedSchool(e.target.checked)}
            className="h-4 w-4 rounded border-line text-brand-600 focus:ring-brand-500"
          />
          <span>{t("vocabBattle.editor.shareWithSchool", "Share with teachers in my school")}</span>
        </label>

        {!editingList && (
          <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-ink">
            <input
              type="checkbox"
              checked={setActiveAfterCreate}
              onChange={(e) => setSetActiveAfterCreate(e.target.checked)}
              className="h-4 w-4 rounded border-line text-brand-600 focus:ring-brand-500"
            />
            <span>{t("vocabBattle.editor.setActiveOnSave", "Set as active class list")}</span>
          </label>
        )}
      </div>

      {/* Mode switcher: Manual vs CSV / Paste */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant={entryMode === "manual" ? "primary" : "secondary"}
            onClick={() => setEntryMode("manual")}
          >
            {t("vocabBattle.editor.manualTab", "Manual editor")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={entryMode === "csv" ? "primary" : "secondary"}
            onClick={() => setEntryMode("csv")}
          >
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            {t("vocabBattle.editor.csvTab", "CSV / Paste import")}
          </Button>
        </div>

        <Badge variant={displayWordCount > 0 ? "brand" : "neutral"}>
          {t("vocabBattle.wordCountBadge", {
            count: displayWordCount,
            max: MAX_VOCAB_PAIRS_PER_LIST,
            defaultValue: "{{count}} / {{max}} words",
          })}
        </Badge>
      </div>

      {entryMode === "manual" ? (
        <div className="space-y-2.5">
          <div className="grid grid-cols-12 gap-2 px-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            <span className="col-span-5">{t("vocabBattle.editor.japaneseCol", "Japanese")}</span>
            <span className="col-span-6">{t("vocabBattle.editor.englishCol", "English")}</span>
            <span className="col-span-1 text-right" />
          </div>

          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {items.map((row, index) => (
              <div key={row.id} className="grid grid-cols-12 items-center gap-2">
                <div className="col-span-5">
                  <Input
                    value={row.ja}
                    onChange={(e) => handleUpdateRow(index, "ja", e.target.value)}
                    placeholder={`${t("vocabBattle.editor.japaneseCol", "Japanese")} ${index + 1}`}
                    maxLength={120}
                  />
                </div>
                <div className="col-span-6">
                  <Input
                    value={row.en}
                    onChange={(e) => handleUpdateRow(index, "en", e.target.value)}
                    placeholder={`${t("vocabBattle.editor.englishCol", "English")} ${index + 1}`}
                    maxLength={120}
                  />
                </div>
                <div className="col-span-1 flex justify-end">
                  <IconButton
                    type="button"
                    variant="ghost"
                    aria-label={t("vocabBattle.editor.removeRow", "Remove row")}
                    onClick={() => handleRemoveRow(index)}
                  >
                    <Trash2 className="h-4 w-4 text-ink-muted hover:text-danger-600" />
                  </IconButton>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={items.length >= MAX_VOCAB_PAIRS_PER_LIST}
              onClick={handleAddRow}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("vocabBattle.editor.addRow", "Add word pair")}
            </Button>
            {items.length >= MAX_VOCAB_PAIRS_PER_LIST && (
              <span className="text-xs text-ink-muted">
                {t("vocabBattle.editor.maxReached", "Maximum of 50 pairs reached.")}
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,.txt,text/csv,text/plain"
                onChange={handleCsvFileChange}
                className="hidden"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                {t("vocabBattle.editor.uploadCsv", "Upload CSV file")}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={handleDownloadTemplate}>
                <Download className="h-4 w-4" aria-hidden="true" />
                {t("vocabBattle.editor.downloadTemplate", "Sample CSV")}
              </Button>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
              <input
                type="checkbox"
                checked={swapColumns}
                onChange={(e) => setSwapColumns(e.target.checked)}
                className="h-4 w-4 rounded border-line text-brand-600"
              />
              <RefreshCw className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
              <span>{t("vocabBattle.editor.swapColumns", "Swap columns (English first)")}</span>
            </label>
          </div>

          <Field
            label={t(
              "vocabBattle.editor.pasteCsvLabel",
              "Or paste 2 columns directly from Excel / Google Sheets",
            )}
          >
            <Textarea
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={"りんご,apple\n図書館,library\n約束する,promise"}
            />
          </Field>

          {csvText.trim().length > 0 && (
            <div className="space-y-3 rounded-xl border border-line bg-surface-muted/50 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-ink">
                  {t("vocabBattle.editor.csvPreviewCount", {
                    count: parsedCsv.items.length,
                    defaultValue: "Parsed {{count}} valid word pair(s)",
                  })}
                </span>
                <div className="flex items-center gap-3 text-ink-muted">
                  {parsedCsv.skippedRows > 0 && (
                    <span>
                      {t("vocabBattle.editor.csvSkipped", {
                        count: parsedCsv.skippedRows,
                        defaultValue: "{{count}} skipped",
                      })}
                    </span>
                  )}
                  {parsedCsv.truncatedCount > 0 && (
                    <span className="font-medium text-warning-500">
                      {t("vocabBattle.editor.csvTruncated", {
                        count: parsedCsv.truncatedCount,
                        defaultValue: "{{count}} over 50-word limit ignored",
                      })}
                    </span>
                  )}
                </div>
              </div>

              {parsedCsv.items.length > 0 && (
                <div className="max-h-36 overflow-y-auto rounded-lg border border-line bg-surface">
                  <table className="w-full text-xs">
                    <thead className="border-b border-line bg-surface-muted/70 text-ink-muted">
                      <tr>
                        <th className="px-3 py-1.5 text-left">
                          {t("vocabBattle.editor.japaneseCol", "Japanese")}
                        </th>
                        <th className="px-3 py-1.5 text-left">
                          {t("vocabBattle.editor.englishCol", "English")}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {parsedCsv.items.slice(0, 12).map((row) => (
                        <tr key={row.id}>
                          <td className="px-3 py-1.5 font-medium text-ink">{row.ja}</td>
                          <td className="px-3 py-1.5 text-ink-muted">{row.en}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={parsedCsv.items.length === 0}
                  onClick={() => handleApplyCsv("replace")}
                >
                  {t("vocabBattle.editor.replaceWithCsv", "Use parsed list")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={parsedCsv.items.length === 0}
                  onClick={() => handleApplyCsv("append")}
                >
                  {t("vocabBattle.editor.appendCsv", "Append to existing rows")}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </form>
  );
}

export default function VocabListEditorDialog({
  open,
  onClose,
  editingList,
  saving,
  onSave,
}: VocabListEditorDialogProps) {
  const { t } = useTranslation();

  return (
    <Dialog
      open={open}
      onClose={() => !saving && onClose()}
      busy={saving}
      size="xl"
      title={
        editingList
          ? t("vocabBattle.editor.editTitle", "Edit Vocabulary List")
          : t("vocabBattle.editor.createTitle", "Create Vocabulary List")
      }
      description={t(
        "vocabBattle.editor.subtitle",
        "Add up to 50 Japanese–English word pairs manually or import a 2-column CSV.",
      )}
      footer={
        <>
          <Button variant="secondary" disabled={saving} onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="vocab-list-editor-form" loading={saving}>
            {t("common.save")}
          </Button>
        </>
      }
    >
      {open && (
        <VocabListEditorForm
          key={editingList?.id ?? "new"}
          editingList={editingList}
          saving={saving}
          onSave={onSave}
        />
      )}
    </Dialog>
  );
}
