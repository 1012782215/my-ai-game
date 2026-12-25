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

let arriveNote = "";

export function setArrive(line: string): void {
  arriveNote = line;
}

export function takeArrive(): string {
  const line = arriveNote;
  arriveNote = "";
  return line;
}
