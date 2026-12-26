import type { Note } from '@app/contracts';

/** Number 1 to 9; higher is newer. */
export const note = (number: number, content: Partial<Note> = {}): Note => ({
  id: `01890a5d-ac96-774b-bcce-b302099a900${number}`,
  title: `Note ${number}`,
  body: '',
  createdAt: `2026-01-0${number}T00:00:00.000Z`,
  updatedAt: `2026-01-0${number}T00:00:00.000Z`,
  ...content,
});
