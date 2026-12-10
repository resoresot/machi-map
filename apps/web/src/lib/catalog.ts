import type { Category, PublicSpot } from '@machi/domain';

export type GroupId = 'all' | 'cafe' | 'bakery' | 'sweets' | 'food' | 'convenience' | 'park' | 'life';
export const GROUPS: { id: GroupId; label: string; cats: Category[]; icon: string | null }[] = [
  { id: 'all', label: 'すべて', cats: [], icon: null },
  { id: 'park', label: '公園・散歩', cats: ['park', 'walk'], icon: 'park.play.v1' },
  { id: 'food', label: 'ごはん', cats: ['food'], icon: 'shop.food.yo.v4' },
  { id: 'cafe', label: 'カフェ', cats: ['cafe'], icon: 'shop.cafe.v4' },
  { id: 'bakery', label: 'パン', cats: ['bakery'], icon: 'shop.bakery.v4' },
  { id: 'sweets', label: 'スイーツ', cats: ['cake'], icon: 'shop.cake.v4' },
  { id: 'convenience', label: 'コンビニ', cats: ['convenience'], icon: 'shop.convenience.v4' },
  { id: 'life', label: '暮らし', cats: ['grocery', 'shop', 'public', 'toilet', 'other'], icon: 'shop.grocery.v4' },
];

/** Landmarks stay visible under every filter (要件 F03: 絞り込み後も駅・主要地形は残す). */
export const ALWAYS_VISIBLE: Category[] = ['station'];

export function matchesGroup(s: PublicSpot, g: GroupId): boolean {
  if (g === 'all') return true;
  if (g === 'life' && (s.category === 'convenience' || s.category === 'pharmacy' ||
    (s.category === 'public' && s.name.includes('保育園')))) return false;
  const cats = GROUPS.find((x) => x.id === g)!.cats;
  return cats.includes(s.category) || s.tags.some((t) => cats.includes(t));
}

export type AmenityFilterKey = 'diaper_change' | 'toilet' | 'parking' | 'step_free';
export const AMENITY_FILTERS: { key: AmenityFilterKey; label: string }[] = [
  { key: 'diaper_change', label: 'おむつ替え台' },
  { key: 'toilet', label: '公衆トイレ' },
  { key: 'parking', label: '駐車場' },
  { key: 'step_free', label: '段差なし' },
];

const PUBLIC_TOILET_CATEGORIES = new Set<Category>(['park', 'walk', 'public', 'toilet']);

export function hasAmenity(s: PublicSpot, key: AmenityFilterKey): boolean {
  if (key === 'toilet') {
    return PUBLIC_TOILET_CATEGORIES.has(s.category) &&
      s.amenities.some((a) => a.key === 'toilet' && a.value === 'yes');
  }
  if (key === 'step_free' || key === 'diaper_change') {
    return s.amenities.some((a) => a.key === key && a.value === 'yes');
  }
  return s.amenities.some((a) => a.key === key && (a.value === 'yes' || a.value === 'conditional'));
}

export function matchesAmenities(s: PublicSpot, keys: AmenityFilterKey[]): boolean {
  return keys.every((k) => hasAmenity(s, k));
}

/** Decorative theme per category for the detail sheet awning & accents. */
export const THEME: Record<Category, { stripe: string; soft: string; ink: string }> = {
  cake: { stripe: '#F3A7AE', soft: '#FDE6E6', ink: '#8C373D' },
  bakery: { stripe: '#EFC46B', soft: '#FCF0D6', ink: '#734E15' },
  cafe: { stripe: '#9CC08A', soft: '#E7F0DD', ink: '#3C5F2E' },
  food: { stripe: '#F0A27E', soft: '#FCE6DA', ink: '#7F3F23' },
  park: { stripe: '#A9CF8A', soft: '#E6F1DA', ink: '#3B5F2A' },
  walk: { stripe: '#E8B6C4', soft: '#FBE8EE', ink: '#7C3C4F' },
  station: { stripe: '#9DBFD8', soft: '#E3EEF6', ink: '#305571' },
  grocery: { stripe: '#B5D28E', soft: '#EAF2DC', ink: '#425F23' },
  convenience: { stripe: '#A8CDE0', soft: '#E4F0F6', ink: '#315B70' },
  pharmacy: { stripe: '#9FD3C0', soft: '#E1F3EC', ink: '#265F4C' },
  shop: { stripe: '#C9B5E3', soft: '#F0EAF8', ink: '#55417C' },
  public: { stripe: '#B9C7DD', soft: '#EAEFF6', ink: '#3D4E6A' },
  toilet: { stripe: '#B9C7DD', soft: '#EAEFF6', ink: '#3D4E6A' },
  other: { stripe: '#D8C7A8', soft: '#F5EFE3', ink: '#5F4E31' },
};
