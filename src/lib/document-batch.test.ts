import { describe, expect, it } from "vitest";
import { BATCH_MAX_FILES, documentNameFromFile, mergeBatchFiles } from "./document-batch";

describe("documentNameFromFile", () => {
  it("tira a extensão e espaços repetidos", () => {
    expect(documentNameFromFile("Ata  AGE 04-12-2026.pdf")).toBe("Ata AGE 04-12-2026");
    expect(documentNameFromFile("foto.final.JPEG")).toBe("foto.final");
  });

  it("mantém a extensão quando o nome ficaria curto demais", () => {
    expect(documentNameFromFile("ab.pdf")).toBe("ab.pdf");
    expect(documentNameFromFile("a.pdf")).toBe("a.pdf");
  });

  it("ganha prefixo quando nem com a extensão chega a 3 caracteres", () => {
    expect(documentNameFromFile("ab")).toBe("Documento ab");
    expect(documentNameFromFile("")).toBe("Documento");
  });

  it("respeita o limite de 200 caracteres", () => {
    expect(documentNameFromFile(`${"x".repeat(300)}.pdf`)).toHaveLength(200);
  });
});

describe("mergeBatchFiles", () => {
  const f = (name: string, size = 10) => ({ name, size, lastModified: 1 });

  it("não repete o mesmo arquivo", () => {
    const r = mergeBatchFiles([f("a.pdf")], [f("a.pdf"), f("b.png")]);
    expect(r.files.map((x) => x.name)).toEqual(["a.pdf", "b.png"]);
    expect(r.duplicates).toBe(1);
  });

  it("arquivos com o mesmo nome e tamanho diferente são arquivos diferentes", () => {
    expect(mergeBatchFiles([f("a.pdf", 1)], [f("a.pdf", 2)]).files).toHaveLength(2);
  });

  it("para no limite do lote", () => {
    const many = Array.from({ length: BATCH_MAX_FILES + 3 }, (_, i) => f(`${i}.pdf`));
    const r = mergeBatchFiles([], many);
    expect(r.files).toHaveLength(BATCH_MAX_FILES);
    expect(r.overLimit).toBe(3);
  });
});
