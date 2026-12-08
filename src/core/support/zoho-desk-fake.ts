// Provide a deterministic in-memory Zoho Desk adapter for isolated local work.
import type { ZohoDeskAdapter, ZohoDeskTicket, ZohoDeskUsage } from './types';

function emptyUsage(): ZohoDeskUsage {
  return { creditWeight: 0, requestCount: 0, requests: [] };
}

export function createFakeZohoDeskAdapter(
  overrides: Partial<ZohoDeskAdapter> = {},
): ZohoDeskAdapter {
  const created = new Map<string, ZohoDeskTicket>();
  let nextId = 1_000_000;
  const fake: ZohoDeskAdapter = {
    async createTicket(input) {
      const ticket: ZohoDeskTicket = {
        contactId: String(nextId + 1),
        homeishTicketId: input.homeishTicketId,
        id: String(nextId),
        modifiedTime: '2026-01-01T00:00:00.000Z',
        number: String(nextId),
        status: 'open',
      };
      nextId += 2;
      created.set(ticket.homeishTicketId ?? '', ticket);
      return {
        ok: true,
        usage: emptyUsage(),
        value: {
          recovered: false,
          skippedScreenshots: 0,
          ticket,
          uploadedScreenshots: input.screenshots.length,
        },
      };
    },
    async deleteContact() {
      return {
        ok: true,
        usage: emptyUsage(),
        value: { alreadyDeleted: false, deleted: true },
      };
    },
    async findTicketByHomeishId(input) {
      return {
        ok: true,
        usage: emptyUsage(),
        value: created.get(input.homeishTicketId) ?? null,
      };
    },
    async getTicket(input) {
      const ticket = [...created.values()].find(
        (candidate) => candidate.id === input.ticketId,
      );
      return ticket
        ? { ok: true, usage: emptyUsage(), value: ticket }
        : { code: 'not_found', ok: false, usage: emptyUsage() };
    },
    async listTicketsChangedSince() {
      return {
        ok: true,
        usage: emptyUsage(),
        value: { nextFrom: null, pages: 0, tickets: [] },
      };
    },
    async uploadMissingScreenshots(input) {
      return {
        ok: true,
        usage: emptyUsage(),
        value: { skipped: 0, uploaded: input.screenshots.length },
      };
    },
  };
  return { ...fake, ...overrides };
}
