// Apply guarded, behaviour-preserving edits to a building layout draft.
import {
  BUILDING_LAYOUT_TEXT,
  MAX_BASEMENTS,
  MAX_FLOORS,
  MAX_SPACES,
  columnsOf,
  createLayoutFloor,
  createLayoutSpace,
  createUnitSpots,
  floorHasDuplex,
  floorHasUnits,
  layoutNotice,
  locateLayoutItem,
  updateFloor,
  type EditResult,
  type LayoutDraft,
  type SpaceKind,
  type WholeUse,
} from './building-layout-model';

const TEXT = BUILDING_LAYOUT_TEXT;

export function addFloor(draft: LayoutDraft, top: boolean): EditResult {
  const levels = draft.floors.map(({ level }) => level);
  if (top && levels.filter((level) => level > 0).length >= MAX_FLOORS)
    return {
      error: layoutNotice(TEXT.floorCount, { count: MAX_FLOORS }),
    };
  if (!top && levels.filter((level) => level < 0).length >= MAX_BASEMENTS)
    return {
      error: layoutNotice(TEXT.basementCount, { count: MAX_BASEMENTS }),
    };
  const edge = top ? draft.floors[0] : draft.floors.at(-1);
  const level = top
    ? Math.max(0, (edge?.level ?? -1) + 1)
    : Math.min(0, edge?.level ?? 1) - 1;
  const added = top
    ? createLayoutFloor(
        level,
        createUnitSpots(
          edge && !edge.whole ? edge.spaces.length : columnsOf(draft.floors),
        ),
      )
    : createLayoutFloor(level, [createLayoutSpace('parking')], true);
  return {
    draft: {
      ...draft,
      floors: top ? [added, ...draft.floors] : [...draft.floors, added],
    },
    notice: layoutNotice(top ? TEXT.floorAdded : TEXT.basementAdded),
  };
}

export function addSpace(draft: LayoutDraft, floorKey: string): EditResult {
  const { floor } = locateLayoutItem(draft, floorKey);
  if (!floor || floor.whole) return { draft };
  if (floor.spaces.length >= MAX_SPACES)
    return {
      error: layoutNotice(TEXT.spaceCount, { count: MAX_SPACES }),
    };
  return {
    draft: updateFloor(draft, floorKey, (item) => ({
      ...item,
      spaces: [...item.spaces, createLayoutSpace('unit')],
    })),
    notice: layoutNotice(TEXT.spaceAdded),
  };
}

export function removeFloor(draft: LayoutDraft, floorKey: string): EditResult {
  const { floor, floorIndex } = locateLayoutItem(draft, floorKey);
  if (!floor) return { draft };
  if (floor.level === 0) return { error: layoutNotice(TEXT.ground) };
  if (floorIndex !== 0 && floorIndex !== draft.floors.length - 1)
    return { error: layoutNotice(TEXT.edgeFloor) };
  if (floorHasUnits(floor)) return { error: layoutNotice(TEXT.floorUnits) };
  if (floorHasDuplex(floor)) return { error: layoutNotice(TEXT.floorDuplex) };
  return {
    draft: {
      ...draft,
      floors: draft.floors.filter(({ key }) => key !== floorKey),
    },
    notice: layoutNotice(TEXT.floorRemoved),
  };
}

export function setFloorUse(
  draft: LayoutDraft,
  floorKey: string,
  use: WholeUse | 'separate',
): EditResult {
  const { floor } = locateLayoutItem(draft, floorKey);
  if (!floor) return { draft };
  if (use !== 'separate' && (floorHasUnits(floor) || floorHasDuplex(floor)))
    return { error: layoutNotice(TEXT.wholeBlocked) };
  if (use === 'separate' && !floor.whole) return { draft };
  const current = floor.whole ? floor.spaces[0] : undefined;
  return {
    draft: updateFloor(draft, floorKey, (item) =>
      use === 'separate'
        ? { ...item, whole: false, spaces: createUnitSpots(3) }
        : {
            ...item,
            whole: true,
            spaces: [
              current?.kind === use
                ? current
                : {
                    ...(current ?? createLayoutSpace(use)),
                    kind: use,
                    name: '',
                  },
            ],
          },
    ),
  };
}

export function copyFloor(
  draft: LayoutDraft,
  floorKey: string,
  from: string,
  to: string,
): EditResult {
  const { floor } = locateLayoutItem(draft, floorKey);
  if (!floor) return { draft };
  if (from === '' || to === '') return { error: layoutNotice(TEXT.copyRange) };
  const low = Math.min(Number(from), Number(to));
  const high = Math.max(Number(from), Number(to));
  const targets = draft.floors.filter(
    (item) => item.key !== floorKey && item.level >= low && item.level <= high,
  );
  if (targets.length === 0) return { error: layoutNotice(TEXT.copyOther) };
  if (targets.some((item) => floorHasUnits(item) || floorHasDuplex(item)))
    return { error: layoutNotice(TEXT.copyBlocked) };
  const keys = new Set(targets.map(({ key }) => key));
  return {
    draft: {
      ...draft,
      floors: draft.floors.map((item) =>
        keys.has(item.key)
          ? {
              ...item,
              whole: floor.whole,
              spaces: floor.spaces.map((source) =>
                createLayoutSpace(
                  source.kind === 'upper' ? 'unit' : source.kind,
                  source.name,
                ),
              ),
            }
          : item,
      ),
    },
    notice: layoutNotice(TEXT.copied, { count: targets.length }),
  };
}

export function setSpaceKind(
  draft: LayoutDraft,
  floorKey: string,
  spaceKey: string,
  kind: SpaceKind,
): EditResult {
  const { space: target } = locateLayoutItem(draft, floorKey, spaceKey);
  if (!target || target.kind === kind) return { draft };
  if (target.unit)
    return {
      error: layoutNotice(TEXT.placed, { unit: target.unit.number }),
    };
  if (target.duplex || target.kind === 'upper')
    return { error: layoutNotice(TEXT.duplexFirst) };
  return {
    draft: updateFloor(draft, floorKey, (floor) => ({
      ...floor,
      spaces: floor.spaces.map((item) =>
        item.key === spaceKey
          ? {
              ...item,
              kind,
              name: kind === 'unit' || kind === 'gap' ? '' : item.name,
            }
          : item,
      ),
    })),
  };
}

export function toggleDuplex(
  draft: LayoutDraft,
  floorKey: string,
  spaceKey: string,
  on: boolean,
): EditResult {
  const {
    floorIndex,
    spaceIndex,
    space: target,
  } = locateLayoutItem(draft, floorKey, spaceKey);
  if (!target || target.kind !== 'unit' || target.duplex === on)
    return { draft };
  const above = draft.floors[floorIndex - 1];
  const upper = above?.spaces[spaceIndex];
  if (
    on &&
    (!above ||
      above.whole ||
      !upper ||
      upper.kind !== 'unit' ||
      upper.unit ||
      upper.duplex)
  )
    return { error: layoutNotice(TEXT.duplexLine) };
  return {
    draft: {
      ...draft,
      floors: draft.floors.map((floor, index) =>
        index === floorIndex || index === floorIndex - 1
          ? {
              ...floor,
              spaces: floor.spaces.map((item, position) =>
                position !== spaceIndex
                  ? item
                  : index === floorIndex
                    ? { ...item, duplex: on }
                    : { ...item, kind: on ? 'upper' : 'unit' },
              ),
            }
          : floor,
      ),
    },
  };
}

function shiftsDuplex(draft: LayoutDraft, floorIndex: number, from: number) {
  const floor = draft.floors[floorIndex];
  const below = draft.floors[floorIndex + 1];
  return Boolean(
    floor?.spaces
      .slice(from)
      .some(({ duplex, kind }) => duplex || kind === 'upper') ||
    below?.spaces.slice(from).some(({ duplex }) => duplex),
  );
}

export function moveSpace(
  draft: LayoutDraft,
  floorKey: string,
  spaceKey: string,
  step: -1 | 1,
): EditResult {
  const { floor, floorIndex, spaceIndex } = locateLayoutItem(
    draft,
    floorKey,
    spaceKey,
  );
  const target = spaceIndex + step;
  if (!floor || spaceIndex < 0 || !floor.spaces[target]) return { draft };
  if (shiftsDuplex(draft, floorIndex, Math.min(spaceIndex, target)))
    return { error: layoutNotice(TEXT.moveBlocked) };
  return {
    draft: updateFloor(draft, floorKey, (item) => {
      const spaces = [...item.spaces];
      [spaces[spaceIndex], spaces[target]] = [
        spaces[target]!,
        spaces[spaceIndex]!,
      ];
      return { ...item, spaces };
    }),
  };
}

export function removeSpace(
  draft: LayoutDraft,
  floorKey: string,
  spaceKey: string,
): EditResult {
  const {
    floor,
    floorIndex,
    spaceIndex,
    space: target,
  } = locateLayoutItem(draft, floorKey, spaceKey);
  if (!floor || !target) return { draft };
  if (target.unit)
    return {
      error: layoutNotice(TEXT.placed, { unit: target.unit.number }),
    };
  if (floor.spaces.length === 1) return { error: layoutNotice(TEXT.oneSpace) };
  if (shiftsDuplex(draft, floorIndex, spaceIndex))
    return { error: layoutNotice(TEXT.removeBlocked) };
  return {
    draft: updateFloor(draft, floorKey, (item) => ({
      ...item,
      spaces: item.spaces.filter(({ key }) => key !== spaceKey),
    })),
    notice: layoutNotice(TEXT.spaceRemoved),
  };
}
