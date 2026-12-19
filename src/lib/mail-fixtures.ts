import "server-only";

import type { MailService, MailThread, Mailbox, ThreadSummary } from "@/lib/mail";
import { withSignature } from "@/lib/mail-format";

/**
 * The in-memory mailbox for e2e test mode (src/lib/e2e.ts): two inboxes and
 * a few threads, so /admin/mail and the Agent's mail tools can be tested
 * without Resend. Changes live in this process only.
 */

const BOXES: Mailbox[] = [
  { id: "box-info", name: "Info", address: "info@yasrise.run", fromName: "Yas Rise", unread: 1, lastReceived: "2026-12-18T09:12:00Z" },
  { id: "box-owner", name: "Owner", address: "kambiz@yasrise.run", fromName: "Owner", unread: 0, lastReceived: "2026-12-17T17:40:00Z" },
];

function seed(): Record<string, MailThread & { box: string; to: string[] }> {
  return {
    "thread-1": {
      box: "info@yasrise.run",
      id: "thread-1",
      subject: "Group run for our team?",
      folder: "inbox",
      read: false,
      to: ["info@yasrise.run"],
      messages: [
        {
          id: "email-1",
          direction: "inbound",
          from: "Lena Fischer <lena@example.com>",
          to: ["info@yasrise.run"],
          cc: [],
          replyTo: [],
          subject: "Group run for our team?",
          html: '<p>Hi Yas Rise,</p><p>Could 12 of us from the office join a Tuesday run in January?</p><p>Thanks, Lena</p><img src="https://example.com/pixel.gif" alt="">',
          text: "Hi Yas Rise,\n\nCould 12 of us from the office join a Tuesday run in January?\n\nThanks, Lena",
          attachments: [{ id: "att-1", filename: "team-list.pdf", size: 48213 }],
          read: false,
          receivedAt: "2026-12-18T09:12:00Z",
        },
      ],
    },
    "thread-2": {
      box: "kambiz@yasrise.run",
      id: "thread-2",
      subject: "Café partnership",
      folder: "inbox",
      read: true,
      to: ["kambiz@yasrise.run"],
      messages: [
        {
          id: "email-2",
          direction: "inbound",
          from: "Café Team <hello@cafe.example>",
          to: ["kambiz@yasrise.run"],
          cc: [],
          replyTo: [],
          subject: "Café partnership",
          html: null,
          text: "Hello Kambiz,\n\nShall we plan the next coffee run together?\n\nBest",
          attachments: [],
          read: true,
          receivedAt: "2026-12-17T17:40:00Z",
        },
      ],
    },
  };
}

let threads = seed();
let counter = 0;

function summary(t: MailThread & { box: string; to: string[] }): ThreadSummary {
  const last = t.messages[t.messages.length - 1];
  return {
    id: t.id,
    subject: t.subject,
    from: t.messages[0].from,
    to: t.to,
    emailCount: t.messages.length,
    hasAttachment: t.messages.some((m) => m.attachments.length > 0),
    read: t.read,
    receivedAt: last.receivedAt,
    folder: t.folder,
  };
}

function find(address: string, id: string) {
  const t = threads[id];
  if (!t || t.box !== address) throw new Error("Thread not found.");
  return t;
}

export function resetFixtureMail() {
  threads = seed();
}

export function fixtureMail(): MailService {
  return {
    async listMailboxes() {
      return BOXES.map((b) => ({
        ...b,
        unread: Object.values(threads).filter((t) => t.box === b.address && !t.read && t.folder === "inbox").length,
      }));
    },
    async listThreads(address, q = {}) {
      const folder = q.folder ?? "inbox";
      const query = q.query?.toLowerCase().trim();
      const list = Object.values(threads)
        .filter((t) => t.box === address && t.folder === folder)
        .filter((t) => !q.unreadOnly || !t.read)
        .filter((t) => !query || JSON.stringify(t).toLowerCase().includes(query))
        .map(summary)
        .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
      return { threads: list, hasMore: false };
    },
    async getThread(address, threadId) {
      const t = find(address, threadId);
      return { id: t.id, subject: t.subject, folder: t.folder, read: t.read, messages: t.messages };
    },
    async updateThread(address, threadId, change) {
      const t = find(address, threadId);
      if (change.read !== undefined) t.read = change.read;
      if (change.folder) t.folder = change.folder;
    },
    async deleteThread(address, threadId) {
      find(address, threadId);
      delete threads[threadId];
    },
    async send(address, mail) {
      const id = `sent-${++counter}`;
      threads[id] = {
        box: address,
        id,
        subject: mail.subject,
        folder: "sent",
        read: true,
        to: mail.to,
        messages: [
          {
            id: `${id}-1`,
            direction: "outbound",
            from: address,
            to: mail.to,
            cc: mail.cc ?? [],
            replyTo: [],
            subject: mail.subject,
            html: null,
            text: withSignature(mail.text, mail.signature),
            attachments: (mail.attachments ?? []).map((f, i) => ({ id: `${id}-a${i}`, filename: f.filename, size: null })),
            read: true,
            receivedAt: new Date().toISOString(),
          },
        ],
      };
      return { id };
    },
    async reply(address, threadId, emailId, mail) {
      const t = find(address, threadId);
      const original = t.messages.find((m) => m.id === emailId) ?? t.messages[0];
      const id = `reply-${++counter}`;
      t.messages.push({
        id,
        direction: "outbound",
        from: address,
        to: [original.from],
        cc: mail.cc ?? [],
        replyTo: [],
        subject: `Re: ${t.subject}`,
        html: null,
        text: withSignature(mail.text, mail.signature),
        attachments: [],
        read: true,
        receivedAt: new Date().toISOString(),
      });
      return { id };
    },
    async forward(address, threadId) {
      find(address, threadId);
      return { id: `fwd-${++counter}` };
    },
    async attachmentUrl() {
      return "https://example.com/attachment.pdf";
    },
  };
}
