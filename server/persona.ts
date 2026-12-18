export type PersonaRelation = {
  id: string;
  of: "npc" | "item";
  bond: string;
  cares: boolean;
  theirCare: boolean;
};

export function relationsJson(rows: PersonaRelation[]): string {
  return JSON.stringify(rows);
}

export function readRelations(raw: string | null | undefined): PersonaRelation[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as unknown;
    if (!Array.isArray(data)) return [];
    return data.filter(isRelation);
  } catch {
    return [];
  }
}

function isRelation(value: unknown): value is PersonaRelation {
  if (!value || typeof value !== "object") return false;
  const row = value as PersonaRelation;
  return Boolean(row.id) && (row.of === "npc" || row.of === "item") && typeof row.bond === "string";
}
