import { describe, it, expect } from "vitest";
import { parseVocabCsv } from "../domain/vocabBattle/csvParser";

describe("vocabCsvParser", () => {
  it("parses comma-separated 2-column CSV with header and UTF-8 BOM", () => {
    const csv = "\uFEFFJapanese,English\r\nりんご,apple\r\n\"青い, 空\",blue sky\r\n";
    const result = parseVocabCsv(csv);

    expect(result.detectedHeader).toBe(true);
    expect(result.skippedRows).toBe(0);
    expect(result.truncatedCount).toBe(0);
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({ ja: "りんご", en: "apple" });
    expect(result.items[1]).toMatchObject({ ja: "青い, 空", en: "blue sky" });
  });

  it("parses tab-delimited paste from Google Sheets / Excel and supports swapColumns", () => {
    const tsv = "English\t日本語\nlibrary\t図書館\npromise\t約束する";
    const result = parseVocabCsv(tsv, { swapColumns: true });

    expect(result.detectedHeader).toBe(true);
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({ ja: "図書館", en: "library" });
    expect(result.items[1]).toMatchObject({ ja: "約束する", en: "promise" });
  });

  it("strips HTML tags, deduplicates rows, and caps at 50 items", () => {
    const rows = ["Japanese,English"];
    rows.push("<b>猫</b>,cat");
    rows.push("猫,cat"); // duplicate after stripping HTML
    for (let i = 1; i <= 55; i++) {
      rows.push(`単語${i},word-${i}`);
    }

    const result = parseVocabCsv(rows.join("\n"));
    expect(result.items).toHaveLength(50);
    expect(result.items[0]).toMatchObject({ ja: "猫", en: "cat" });
    expect(result.skippedRows).toBe(1);
    expect(result.truncatedCount).toBe(6);
  });
});
