import {
  Bath,
  Snowflake,
  Wifi,
  Tv,
  Sunrise,
  DoorOpen,
  Wine,
  Refrigerator,
  Lock,
  Briefcase,
  Coffee,
  Phone,
  Wind,
  Shirt,
  Microwave,
  CigaretteOff,
  type LucideIcon,
} from "lucide-react";

/**
 * Fixed vocabulary for hotel_rooms.amenities (migration 20261128000001) —
 * the structured "does this room have X" facts (private bathroom, air
 * conditioning, Wi-Fi, TV, breakfast, …). Kept separate from the hotel-level
 * vocabulary in lib/config/amenities.ts because these describe what is
 * inside one room, not the property. Free-text extras still go in the
 * room's existing `features` list.
 *
 * A code is only stored when an official source states it — an absent code
 * means "not stated", never "the room doesn't have it".
 */
export const ROOM_AMENITY_CODES = [
  "private_bathroom",
  "air_conditioning",
  "wifi",
  "tv",
  "breakfast_included",
  "balcony",
  "minibar",
  "mini_fridge",
  "safe",
  "work_desk",
  "tea_coffee",
  "telephone",
  "hairdryer",
  "iron",
  "microwave",
  "non_smoking",
] as const;

export type RoomAmenityCode = (typeof ROOM_AMENITY_CODES)[number];

export const ROOM_AMENITY_ICON: Record<RoomAmenityCode, LucideIcon> = {
  private_bathroom: Bath,
  air_conditioning: Snowflake,
  wifi: Wifi,
  tv: Tv,
  breakfast_included: Sunrise,
  balcony: DoorOpen,
  minibar: Wine,
  mini_fridge: Refrigerator,
  safe: Lock,
  work_desk: Briefcase,
  tea_coffee: Coffee,
  telephone: Phone,
  hairdryer: Wind,
  iron: Shirt,
  microwave: Microwave,
  non_smoking: CigaretteOff,
};

/** Drops unknown/legacy strings so callers only ever render known codes. */
export function knownRoomAmenities(values: string[] | undefined): RoomAmenityCode[] {
  if (!values) return [];
  return values.filter((v): v is RoomAmenityCode => (ROOM_AMENITY_CODES as readonly string[]).includes(v));
}
