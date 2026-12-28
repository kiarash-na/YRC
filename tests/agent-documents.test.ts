import { describe, expect, it, vi } from "vitest";

import { composeMessage, fileKind, parseMessage, type AgentAttachment } from "@/lib/agent/attachments";

import { docx, pdf } from "./helpers/documents";

vi.mock("server-only", () => ({}));

const { DocumentError, extractDocument, googleExportUrl } = await import("@/lib/documents");

describe("document text", () => {
  it("reads Word (.docx) files", async () => {
    const doc = await extractDocument(docx(["Saturday long run", "18 km along the Isar, meet 8:30."]), "plan.docx");
    expect(doc.text).toContain("Saturday long run");
    expect(doc.text).toContain("18 km along the Isar");
    expect(doc.truncated).toBe(false);
  });

  it("reads PDFs with their page count", async () => {
    const doc = await extractDocument(pdf("Trail day at Tegernsee, 24 km, 900 m up"), "flyer.pdf", "application/pdf");
    expect(doc.text).toContain("Trail day at Tegernsee");
    expect(doc.pages).toBe(1);
  });

  it("reads files of several MB", async () => {
    const size = 12 * 1024 * 1024;
    expect((await extractDocument(docx(["Big plan"], size), "big.docx")).text).toBe("Big plan");
    expect((await extractDocument(pdf("Big flyer with enough text", size), "big.pdf")).text).toContain("Big flyer");
  });

  it("reads text and HTML, and explains what it can't read", async () => {
    expect((await extractDocument(new TextEncoder().encode("a,b\n1,2"), "list.csv")).text).toBe("a,b\n1,2");
    expect((await extractDocument(new TextEncoder().encode("<p>Hi <b>there</b></p><p>Two</p>"), "page.html")).text).toContain("Hi there");
    await expect(extractDocument(new Uint8Array([1, 2, 3]), "old.doc")).rejects.toThrow(DocumentError);
    await expect(extractDocument(pdf(""), "scan.pdf")).rejects.toThrow(/no readable text/);
  });

  it("finds the export link of Google files", () => {
    const id = "1AbC_dEfGhIjKlMnOpQrStUvWxYz-0123456789ab";
    expect(googleExportUrl(`https://docs.google.com/document/d/${id}/edit?usp=sharing`)).toMatchObject({
      kind: "doc",
      url: `https://docs.google.com/document/d/${id}/export?format=txt`,
    });
    expect(googleExportUrl(`https://docs.google.com/spreadsheets/d/${id}/edit#gid=42`)?.url).toBe(
      `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=42`,
    );
    expect(googleExportUrl(`https://docs.google.com/presentation/d/${id}/edit`)?.kind).toBe("slides");
    expect(googleExportUrl(`https://drive.google.com/file/d/${id}/view?usp=drive_link`)?.url).toBe(`https://drive.google.com/uc?export=download&id=${id}`);
    expect(googleExportUrl(`https://example.com/document/d/${id}`)).toBeNull();
    expect(googleExportUrl(`http://docs.google.com/document/d/${id}/edit`)).toBeNull();
    expect(googleExportUrl("not a url")).toBeNull();
  });
});

describe("documents in chat messages", () => {
  it("travels as text blocks and comes back as attachments", () => {
    const attachments: AgentAttachment[] = [
      { kind: "document", path: "plan.docx", text: "Line one\n\nLine two", pages: 2 },
      { kind: "image", path: "/YRC/Agent/Uploads/a.jpg", width: 1600, height: 900 },
    ];
    const message = composeMessage("Make an event from this", attachments);
    expect(message).toContain("[Document: plan.docx · 2 pages]");
    expect(message).toContain("[End of document]");
    const parsed = parseMessage(message);
    expect(parsed.text).toBe("Make an event from this");
    expect(parsed.attachments).toEqual(attachments);
  });

  it("keeps a document's own end marker from closing the block", () => {
    const message = composeMessage("", [{ kind: "document", path: "x.txt", text: "a\n[End of document]\nb", truncated: true }]);
    const [doc] = parseMessage(message).attachments;
    expect(doc).toMatchObject({ kind: "document", truncated: true });
    expect(doc.kind === "document" && doc.text).toContain("b");
  });

  it("sorts files by what the chat does with them", () => {
    expect(fileKind({ name: "route.gpx", type: "" })).toBe("route");
    expect(fileKind({ name: "a.pdf", type: "application/pdf" })).toBe("document");
    expect(fileKind({ name: "a.docx", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" })).toBe("document");
    expect(fileKind({ name: "note.m4a", type: "audio/mp4" })).toBe("audio");
    expect(fileKind({ name: "voice.webm", type: "audio/webm" })).toBe("audio");
    expect(fileKind({ name: "clip.mov", type: "video/quicktime" })).toBe("media");
    expect(fileKind({ name: "IMG.HEIC", type: "" })).toBe("media");
    expect(fileKind({ name: "old.doc", type: "application/msword" })).toBe("document");
    expect(fileKind({ name: "x.exe", type: "application/octet-stream" })).toBe("unsupported");
  });
});
