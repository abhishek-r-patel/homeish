// Validate complete layout saves and unit placement requests.
import { z } from 'zod';
import {
  BUILDING_LAYOUT_TEXT,
  MAX_BASEMENTS,
  MAX_FLOORS,
  MAX_SPACES,
  SPACE_KINDS,
  WHOLE_USES,
  layoutNotice,
  type LayoutDraft,
  type Notice,
} from './building-layout-model';

const id = z.uuid();
const optionalText = (limit: number) =>
  z
    .string()
    .trim()
    .max(limit)
    .nullable()
    .transform((value) => value || null);
const payloadFloors = z
  .array(
    z
      .object({
        level: z.number().int().min(-MAX_BASEMENTS).max(MAX_FLOORS),
        label: optionalText(30),
        whole: z.boolean(),
        spaces: z
          .array(
            z
              .object({
                id: id.nullable(),
                kind: z.enum([...SPACE_KINDS, 'upper']),
                name: optionalText(40),
                duplex: z.boolean(),
              })
              .strict(),
          )
          .min(1)
          .max(MAX_SPACES),
      })
      .strict(),
  )
  .min(1)
  .max(MAX_FLOORS + MAX_BASEMENTS + 1);
type PayloadFloor = z.infer<typeof payloadFloors>[number];
const TEXT = BUILDING_LAYOUT_TEXT;

function floorsProblem(floors: readonly PayloadFloor[]): Notice | null {
  const levels = floors.map(({ level }) => level);
  if (
    !levels.includes(0) ||
    levels.some((level, index) => index > 0 && level !== levels[index - 1]! - 1)
  )
    return layoutNotice(TEXT.floors);
  for (const floor of floors) {
    if (floor.spaces.length < 1 || floor.spaces.length > MAX_SPACES)
      return layoutNotice(TEXT.spaceCount, { count: MAX_SPACES });
    if (
      floor.whole &&
      (floor.spaces.length !== 1 ||
        !(WHOLE_USES as readonly string[]).includes(floor.spaces[0]!.kind))
    )
      return layoutNotice(TEXT.whole);
  }
  const byLevel = new Map(floors.map((floor) => [floor.level, floor]));
  for (const floor of floors) {
    for (const [index, item] of floor.spaces.entries()) {
      const above = byLevel.get(floor.level + 1);
      const below = byLevel.get(floor.level - 1);
      if (
        (item.duplex &&
          (item.kind !== 'unit' ||
            !above ||
            above.whole ||
            above.spaces[index]?.kind !== 'upper')) ||
        (item.kind === 'upper' && !below?.spaces[index]?.duplex)
      )
        return layoutNotice(TEXT.duplexLine);
    }
  }
  return null;
}

export function toSavePayload(draft: LayoutDraft, version: string | null) {
  return {
    name: draft.name.trim(),
    version,
    floors: draft.floors.map((floor) => ({
      level: floor.level,
      label: floor.label.trim() || null,
      whole: floor.whole,
      spaces: floor.spaces.map((item) => ({
        id: item.id,
        kind: item.kind,
        name:
          item.kind === 'unit' || item.kind === 'upper' || item.kind === 'gap'
            ? null
            : item.name.trim() || null,
        duplex: item.duplex,
      })),
    })),
  };
}

export function layoutProblem(draft: LayoutDraft): Notice | null {
  const name = draft.name.trim();
  if (name.length < 1 || name.length > 60) return layoutNotice(TEXT.name);
  const payload = toSavePayload(draft, null);
  if (payload.floors.filter(({ level }) => level > 0).length > MAX_FLOORS)
    return layoutNotice(TEXT.floorCount, { count: MAX_FLOORS });
  if (payload.floors.filter(({ level }) => level < 0).length > MAX_BASEMENTS)
    return layoutNotice(TEXT.basementCount, { count: MAX_BASEMENTS });
  return floorsProblem(payload.floors);
}

export const buildingLayoutInput = z
  .object({
    name: z.string().trim().min(1, TEXT.name).max(60, TEXT.name),
    version: z
      .string()
      .regex(/^[a-f0-9]{32}$/)
      .nullable(),
    floors: payloadFloors,
  })
  .strict()
  .superRefine(({ floors }, ctx) => {
    const problem = floorsProblem(floors);
    if (problem)
      ctx.addIssue({
        code: 'custom',
        message: problem.values ? TEXT.floors : problem.text,
      });
  });

export const buildingPlacementInput = z
  .object({
    blockId: id,
    spaceId: id.nullable(),
    version: z
      .string()
      .regex(/^[a-f0-9]{32}$/)
      .nullable(),
  })
  .strict();
