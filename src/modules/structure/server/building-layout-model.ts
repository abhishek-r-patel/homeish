// Define building layout contracts and create stable designer drafts.
import { z } from 'zod';

export const MAX_FLOORS = 99;
export const MAX_BASEMENTS = 5;
export const MAX_SPACES = 20;
export const SPACE_KINDS = [
  'unit',
  'parking',
  'amenity',
  'shop',
  'service',
  'gap',
] as const;
export type SpaceKind = (typeof SPACE_KINDS)[number];
type Kind = SpaceKind | 'upper';
export const WHOLE_USES = ['parking', 'amenity', 'shop', 'service'] as const;
export type WholeUse = (typeof WHOLE_USES)[number];
export const KIND_NAMES: Record<SpaceKind, string> = {
  unit: 'Unit Spot',
  parking: 'Parking',
  amenity: 'Amenity',
  shop: 'Shop / Commercial',
  service: 'Service Room',
  gap: 'Blank Gap',
};

export const BUILDING_LAYOUT_TEXT = {
  name: 'Building name must be 1 to 60 characters.',
  floors: 'Floors must run without gaps and include Ground.',
  floorCount: 'A building can have up to {count} floors.',
  basementCount: 'A building can have up to {count} basements.',
  spaceCount: 'A floor can have 1 to {count} spaces.',
  whole: 'A whole floor must be one parking, amenity, shop or service space.',
  duplexLine:
    'A duplex needs a free unit spot directly above, in the same position.',
  floorAdded: 'Floor added.',
  basementAdded: 'Basement added.',
  spaceAdded: 'Unit spot added. No unit record created.',
  ground: 'Ground cannot be removed.',
  edgeFloor:
    'Only the top floor or the lowest basement can be removed, so floor numbers stay in order.',
  floorUnits: 'Move this floor’s units in Unit 360 first.',
  floorDuplex: 'Turn off the duplex on this floor first.',
  floorRemoved: 'Floor removed.',
  wholeBlocked:
    'Move this floor’s units and turn off duplexes before making it one whole space.',
  copyRange: 'Choose the first and last floor to copy to.',
  copyOther: 'Choose floors other than the one being copied.',
  copyBlocked:
    'A floor in that range has placed units or a duplex, so it cannot be overwritten.',
  copied: 'Layout copied to {count} floors. Units and duplexes are not copied.',
  placed: 'Unit {unit} is placed here. Move it in Unit 360 first.',
  duplexFirst: 'Turn off the duplex first.',
  moveBlocked:
    'Spots in line with a duplex cannot be moved. Turn off the duplex first.',
  oneSpace: 'A floor needs at least one space.',
  removeBlocked:
    'Removing this spot would shift a duplex out of line. Turn that duplex off first.',
  spaceRemoved: 'Spot removed.',
} as const;
export const BUILDING_LAYOUT_MESSAGES: readonly string[] =
  Object.values(BUILDING_LAYOUT_TEXT);
export type Notice = {
  text: string;
  values?: Readonly<Record<string, string | number>>;
};
export const layoutNotice = (
  text: string,
  values?: Notice['values'],
): Notice => ({ text, values });

const id = z.uuid();
const placedUnit = z.object({ id, number: z.string() }).strict();
export const buildingLayoutSchema = z
  .object({
    buildings: z.array(z.object({ id, name: z.string() }).strict()),
    selected: id.nullable(),
    version: z.string().nullable(),
    floors: z.array(
      z
        .object({
          id,
          level: z.number().int(),
          label: z.string().nullable(),
          whole: z.boolean(),
          spaces: z.array(
            z
              .object({
                id,
                position: z.number().int(),
                kind: z.enum([...SPACE_KINDS, 'upper']),
                name: z.string().nullable(),
                duplex: z.boolean(),
                unit: placedUnit.nullable(),
              })
              .strict(),
          ),
        })
        .strict(),
    ),
  })
  .strict();
export type BuildingLayout = z.infer<typeof buildingLayoutSchema>;
export type LayoutSpace = {
  key: string;
  id: string | null;
  kind: Kind;
  name: string;
  duplex: boolean;
  unit: { id: string; number: string } | null;
};
export type LayoutFloor = {
  key: string;
  level: number;
  label: string;
  whole: boolean;
  spaces: LayoutSpace[];
};
export type LayoutDraft = { name: string; floors: LayoutFloor[] };
export type EditResult =
  { draft: LayoutDraft; notice?: Notice } | { error: Notice };

let sequence = 0;
const newKey = () => `new-${(sequence += 1)}`;
export const createLayoutSpace = (kind: Kind, name = ''): LayoutSpace => ({
  key: newKey(),
  id: null,
  kind,
  name,
  duplex: false,
  unit: null,
});
export const createUnitSpots = (count: number) =>
  Array.from({ length: count }, () => createLayoutSpace('unit'));
export const createLayoutFloor = (
  level: number,
  spaces: LayoutSpace[],
  whole = false,
): LayoutFloor => ({ key: newKey(), level, label: '', whole, spaces });
const wholeFloor = (level: number, use: WholeUse) =>
  createLayoutFloor(level, [createLayoutSpace(use)], true);
export const floorHasUnits = (floor: LayoutFloor) =>
  floor.spaces.some(({ unit }) => unit);
export const floorHasDuplex = (floor: LayoutFloor) =>
  floor.spaces.some(({ duplex, kind }) => duplex || kind === 'upper');
const clamp = (value: string, low: number, high: number) =>
  Math.min(high, Math.max(low, Math.trunc(Number(value)) || low));

export function draftFromLayout(
  name: string,
  floors: BuildingLayout['floors'],
): LayoutDraft {
  return {
    name,
    floors: floors.map((floor) => ({
      key: floor.id,
      level: floor.level,
      label: floor.label ?? '',
      whole: floor.whole,
      spaces: floor.spaces.map((item) => ({
        key: item.id,
        id: item.id,
        kind: item.kind,
        name: item.name ?? '',
        duplex: item.duplex,
        unit: item.unit,
      })),
    })),
  };
}

export function createDraft(setup: {
  name: string;
  floors: string;
  basements: string;
  spaces: string;
  ground: 'parking' | 'units' | 'shop';
}): LayoutDraft {
  const above = clamp(setup.floors, 0, MAX_FLOORS);
  const below = clamp(setup.basements, 0, MAX_BASEMENTS);
  const width = clamp(setup.spaces, 1, MAX_SPACES);
  return {
    name: setup.name.trim(),
    floors: [
      ...Array.from({ length: above }, (_, index) =>
        createLayoutFloor(above - index, createUnitSpots(width)),
      ),
      setup.ground === 'parking'
        ? wholeFloor(0, 'parking')
        : createLayoutFloor(
            0,
            setup.ground === 'shop'
              ? Array.from({ length: width }, () => createLayoutSpace('shop'))
              : createUnitSpots(width),
          ),
      ...Array.from({ length: below }, (_, index) =>
        wholeFloor(-(index + 1), 'parking'),
      ),
    ],
  };
}

export function updateFloor(
  draft: LayoutDraft,
  floorKey: string,
  update: (floor: LayoutFloor) => LayoutFloor,
): LayoutDraft {
  return {
    ...draft,
    floors: draft.floors.map((floor) =>
      floor.key === floorKey ? update(floor) : floor,
    ),
  };
}

export function locateLayoutItem(
  draft: LayoutDraft,
  floorKey: string,
  spaceKey?: string,
) {
  const floorIndex = draft.floors.findIndex(({ key }) => key === floorKey);
  const floor = draft.floors[floorIndex];
  const spaceIndex =
    floor?.spaces.findIndex(({ key }) => key === spaceKey) ?? -1;
  return {
    floorIndex,
    floor,
    spaceIndex,
    space: floor?.spaces[spaceIndex],
  };
}

export function columnsOf(floors: LayoutFloor[]) {
  return Math.max(
    1,
    ...floors.filter(({ whole }) => !whole).map(({ spaces }) => spaces.length),
  );
}
