import { describe, it, expect } from "vitest";
import { escapeCsvCell, serializeCsv } from "../utils/csv";
import { resolveBackgroundConfig } from "../utils/themeBackground";

describe("CSV utilities", () => {
  describe("escapeCsvCell", () => {
    it("escapes commas, quotes, and newlines per RFC-4180", () => {
      expect(escapeCsvCell("plain")).toBe("plain");
      expect(escapeCsvCell("a,b")).toBe('"a,b"');
      expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
      expect(escapeCsvCell("line1\nline2")).toBe('"line1\nline2"');
      expect(escapeCsvCell("line1\r\nline2")).toBe('"line1\r\nline2"');
    });

    it("prefixes formula-injection triggers with a leading single quote", () => {
      expect(escapeCsvCell("=SUM(A1)")).toBe("'=SUM(A1)");
      expect(escapeCsvCell("+cmd")).toBe("'+cmd");
      expect(escapeCsvCell("-1+1")).toBe("'-1+1");
      expect(escapeCsvCell("@evil")).toBe("'@evil");
      expect(escapeCsvCell("\tfoo")).toBe("'\tfoo");
    });

    it("serializes null and undefined to empty string", () => {
      expect(escapeCsvCell(null)).toBe("");
      expect(escapeCsvCell(undefined)).toBe("");
    });
  });

  describe("serializeCsv", () => {
    it("serializes headers and rows with CRLF and proper cell escaping", () => {
      const csv = serializeCsv(
        ["Name", "Formula", "Notes"],
        [
          ["Alice", "=1+1", null],
          ["Bob, Jr.", 'He said "ok"', undefined],
        ],
      );

      expect(csv).toBe(
        'Name,Formula,Notes\r\nAlice,\'=1+1,\r\n"Bob, Jr.","He said ""ok""",',
      );
    });
  });
});

describe("Theme background utilities", () => {
  describe("resolveBackgroundConfig", () => {
    it("returns backgroundImage and overlay: true without backgroundAttachment: 'fixed' for valid https and root-relative URLs", () => {
      const httpsConfig = resolveBackgroundConfig({
        background_image_url: "https://cdn.example.com/themes/spring.webp",
      });
      expect(httpsConfig.overlay).toBe(true);
      expect(httpsConfig.style.backgroundImage).toBe(
        'url("https://cdn.example.com/themes/spring.webp")',
      );
      expect(httpsConfig.style.backgroundAttachment).toBeUndefined();

      const relativeConfig = resolveBackgroundConfig({
        background_image_url: "/spring_theme.webp",
      });
      expect(relativeConfig.overlay).toBe(true);
      expect(relativeConfig.style.backgroundImage).toBe('url("/spring_theme.webp")');
      expect(relativeConfig.style.backgroundAttachment).toBeUndefined();
    });

    it("rejects malicious or non-HTTPS URLs and falls back to linear gradient with overlay: false", () => {
      const maliciousUrls = [
        "javascript:alert(1)",
        "http://insecure.example.com/bg.png",
        'https://cdn.example.com/bg.png"onerror="alert(1)',
        "https://cdn.example.com/bg(1).png",
      ];

      for (const badUrl of maliciousUrls) {
        const result = resolveBackgroundConfig({
          background_image_url: badUrl,
          primary_color: "#123456",
          secondary_color: "#654321",
        });

        expect(result.overlay).toBe(false);
        expect(result.style.backgroundImage).toBeUndefined();
        expect(result.style.background).toBe(
          "linear-gradient(135deg, #123456 0%, #654321 100%)",
        );
      }
    });

    it("falls back to default gradient when theme is missing", () => {
      expect(resolveBackgroundConfig(null)).toEqual({
        style: {
          background: "linear-gradient(135deg, #1B5E4A 0%, #0F3D2E 100%)",
        },
        overlay: false,
      });

      expect(resolveBackgroundConfig(undefined)).toEqual({
        style: {
          background: "linear-gradient(135deg, #1B5E4A 0%, #0F3D2E 100%)",
        },
        overlay: false,
      });
    });
  });
});
