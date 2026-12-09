import { describe, expect, it } from "vitest";
import { canPreview, embedUrlForLink, parseCsv, previewKind } from "./file-preview";

describe("previewKind", () => {
  it("usa o tipo conferido pelo servidor", () => {
    expect(previewKind({ name: "ata", mimeType: "application/pdf" })).toBe("pdf");
    expect(previewKind({ name: "x.bin", mimeType: "image/png" })).toBe("image");
    expect(previewKind({ name: "x", mimeType: "video/quicktime" })).toBe("video");
    expect(previewKind({ name: "x", mimeType: "audio/mpeg" })).toBe("audio");
    expect(previewKind({ name: "x", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" })).toBe("docx");
    expect(previewKind({ name: "x", mimeType: "application/vnd.oasis.opendocument.spreadsheet" })).toBe("sheet");
    expect(previewKind({ name: "x", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" })).toBe("slides");
    expect(previewKind({ name: "x", mimeType: "text/csv" })).toBe("csv");
    expect(previewKind({ name: "x", mimeType: "text/plain" })).toBe("text");
  });
  it("cai na extensão quando o tipo é genérico", () => {
    expect(previewKind({ name: "Relatório.PDF", mimeType: "application/octet-stream" })).toBe("pdf");
    expect(previewKind({ name: "clip.mp4", mimeType: "" })).toBe("video");
    expect(previewKind({ name: "arquivo.zip", mimeType: "application/zip" })).toBe("none");
    expect(canPreview({ name: "link", mimeType: "text/uri-list" })).toBe(false);
    expect(canPreview(null)).toBe(false);
  });
});

describe("embedUrlForLink", () => {
  it("embute Google Drive, Docs e YouTube", () => {
    expect(embedUrlForLink("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing")).toBe("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/preview");
    expect(embedUrlForLink("https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp")).toBe("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/preview");
    expect(embedUrlForLink("https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp/edit#gid=0")).toBe("https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp/preview");
    expect(embedUrlForLink("https://youtu.be/dQw4w9WgXcQ")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(embedUrlForLink("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
  });
  it("recusa o resto", () => {
    expect(embedUrlForLink("http://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view")).toBeNull();
    expect(embedUrlForLink("https://onedrive.live.com/x")).toBeNull();
    expect(embedUrlForLink("https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp")).toBeNull();
    expect(embedUrlForLink("javascript:alert(1)")).toBeNull();
  });
});

describe("parseCsv", () => {
  it("lê vírgula, ponto e vírgula e aspas", () => {
    expect(parseCsv('nome,valor\n"Silva, Ana",10\r\nBruno,"2""0"')).toEqual([["nome", "valor"], ["Silva, Ana", "10"], ["Bruno", '2"0']]);
    expect(parseCsv("﻿a;b;c\n1;2;3\n")).toEqual([["a", "b", "c"], ["1", "2", "3"]]);
  });
});
