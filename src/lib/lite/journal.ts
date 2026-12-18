// The limits of a journal entry, shared by the form and the server.
export const JOURNAL_MIN = 300;
export const JOURNAL_MAX = 8000;
export const ENTRY_KINDS = ["business", "technical"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];
