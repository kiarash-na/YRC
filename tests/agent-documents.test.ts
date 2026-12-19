import { crc32 } from "node:zlib";
import { describe, expect, it, vi } from "vitest";

import { composeMessage, fileKind, parseMessage, type AgentAttachment } from "@/lib/agent/attachments";

vi.mock("server-only", () => ({}));

const { DocumentError, extractDocument, googleExportUrl } = await import("@/lib/documents");

/** A ZIP with stored (uncompressed) entries: enough for a .docx. */
function zip(files: Record<string, string>): Uint8Array {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text, "utf8");
    const fileName = Buffer.from(name, "utf8");
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(fileName.length, 26);
    parts.push(local, fileName, data);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(fileName.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, fileName);
    offset += 30 + fileName.length + data.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, dir, end]));
}

function docx(paragraphs: string[]): Uint8Array {
  const body = paragraphs.map((p) => `<w:p><w:r><w:t xml:space="preserve">${p}</w:t></w:r></w:p>`).join("");
  return zip({
    "[Content_Types].xml":
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    "_rels/.rels":
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    "word/document.xml": `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
  });
}

/** A one-page PDF with a line of text in Helvetica. */
function pdf(line: string): Uint8Array {
  const stream = `BT /F1 18 Tf 72 720 Td (${line}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Uint8Array(Buffer.from(out, "latin1"));
}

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
