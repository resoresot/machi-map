import floors from '../../../../data/floors.json';

type FloorEntry = { building?: unknown; floor?: unknown; displayAnchor?: { position?: unknown } };

export function floorEntry(data: unknown, id: string) {
  return data && typeof data === 'object' ? (data as Record<string, FloorEntry | undefined>)[id] : undefined;
}

export function spotFloor(data: unknown, id: string) {
  const raw = String(floorEntry(data, id)?.floor ?? '').normalize('NFKC').trim();
  return /^[1-9]\d*F?$/i.test(raw) ? Number.parseInt(raw, 10) : 0;
}

export { floors };
