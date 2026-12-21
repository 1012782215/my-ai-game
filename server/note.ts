let playNote = "";

export function setPlayNote(message: string): void {
  playNote = message.trim();
}

export function clearPlayNote(): void {
  playNote = "";
}

export function currentPlayNote(): string {
  return playNote;
}
