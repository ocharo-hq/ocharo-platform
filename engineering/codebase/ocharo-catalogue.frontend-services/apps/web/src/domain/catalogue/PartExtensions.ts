import { MergeExtensions } from './MergeExtensions';

/** Defines which side changed something since the revision the edits started from. */
export const ChangeSide = {
  /** Refers to something only the edits changed. */
  Mine: 'mine',
  /** Refers to something only the saved version changed. */
  Theirs: 'theirs',
  /** Refers to something both changed, differently; the edits win it. */
  Both: 'both',
  /** Refers to an edit of something the saved version removed for good. */
  Lost: 'lost',
} as const;

export type ChangeSide = (typeof ChangeSide)[keyof typeof ChangeSide];

/** Represents the three versions a refused save compares: as read, as edited here and as stored now. */
export interface Versions<T> {
  readonly base: T;
  readonly mine: T;
  readonly theirs: T;
}

/** Represents a value as the parts that change on their own, by key and in order. */
export type Parts = ReadonlyMap<string, unknown>;

/** Defines how the parts of one value are kept. */
export interface PartRules {
  /** Whether a part they removed cannot be saved again. */
  readonly isBound?: boolean;
  /** Whether two edits of one part are joined where they touch different fields of it. */
  readonly isJoined?: boolean;
}

/** Represents who changed one part. */
export interface PartDifference {
  readonly key: string;
  readonly side: ChangeSide;
}

type Fields = Readonly<Record<string, unknown>>;

const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null;

/** Reads one field of the three versions of a part. */
function fieldOf({ base, mine, theirs }: Versions<unknown>, field: string): Versions<unknown> {
  const read = (part: unknown) => (isFields(part) ? part[field] : undefined);
  return { base: read(base), mine: read(mine), theirs: read(theirs) };
}

function fieldsOf({ mine, theirs }: Versions<unknown>): string[] {
  return isFields(mine) && isFields(theirs) ? [...new Set([...Object.keys(theirs), ...Object.keys(mine)])] : [];
}

/** Lists the sides that changed a value the edits and the saved version disagree on; two when nothing overlaps. */
function sides(versions: Versions<unknown>, rules: PartRules = {}): ChangeSide[] {
  const { base, mine, theirs } = versions;
  const [started, edited, saved] = [base, mine, theirs].map(MergeExtensions.content);
  if (edited === saved) return [];
  if (edited === started) return [ChangeSide.Theirs];
  if (saved === started) return [ChangeSide.Mine];
  if (rules.isBound && theirs === undefined && base !== undefined) return [ChangeSide.Lost];
  const fields = rules.isJoined ? fieldsOf(versions) : [];
  const overlaps = fields.some((field) => sides(fieldOf(versions, field))[0] === ChangeSide.Both);
  return fields.length && !overlaps ? [ChangeSide.Mine, ChangeSide.Theirs] : [ChangeSide.Both];
}

/** Takes the side that changed a value; the edits win what both changed, field by field where the rules join it. */
function take(versions: Versions<unknown>, rules: PartRules = {}): unknown {
  const [side, other] = sides(versions, rules);
  if (side === undefined || side === ChangeSide.Theirs || side === ChangeSide.Lost) return versions.theirs;
  if (!rules.isJoined || (side === ChangeSide.Mine && !other)) return versions.mine;
  const fields = fieldsOf(versions);
  if (!fields.length) return versions.mine;
  return Object.fromEntries(fields.map((field) => [field, take(fieldOf(versions, field))]));
}

/** Reads the order each version gives the parts all three hold. */
function orders({ base, mine, theirs }: Versions<Parts>): Versions<readonly string[]> {
  const read = (parts: Parts) => [...parts.keys()].filter((key) => base.has(key) && mine.has(key) && theirs.has(key));
  return { base: read(base), mine: read(mine), theirs: read(theirs) };
}

function partOf({ base, mine, theirs }: Versions<Parts>, key: string): Versions<unknown> {
  return { base: base.get(key), mine: mine.get(key), theirs: theirs.get(key) };
}

/** Lists every key in the order a merge keeps: mine when the edits moved a part, else the saved one. */
function keysOf(versions: Versions<Parts>): string[] {
  const { mine, theirs } = versions;
  const [side] = sides(orders(versions));
  const isMoved = side === ChangeSide.Mine || side === ChangeSide.Both;
  return [...new Set([...(isMoved ? mine.keys() : theirs.keys()), ...theirs.keys(), ...mine.keys()])];
}

/** Extends the three versions of a value for a save that met another. */
export const PartExtensions = {
  sides,
  /** Lists who moved the parts all three versions hold; none when their order agrees. */
  moves: (versions: Versions<Parts>): ChangeSide[] => sides(orders(versions)),
  /** Lists who changed each part the edits and the saved version disagree on, in the order the edits show them. */
  differences(versions: Versions<Parts>, rules?: PartRules): PartDifference[] {
    const keys = new Set([...versions.mine.keys(), ...keysOf(versions), ...versions.base.keys()]);
    return [...keys].flatMap((key) => sides(partOf(versions, key), rules).map((side) => ({ key, side })));
  },
  /** Joins the parts each side added, changed or removed. */
  merge(versions: Versions<Parts>, rules?: PartRules): Map<string, unknown> {
    const merged = keysOf(versions).map((key) => [key, take(partOf(versions, key), rules)] as const);
    return new Map(merged.filter(([, part]) => part !== undefined));
  },
} as const;
