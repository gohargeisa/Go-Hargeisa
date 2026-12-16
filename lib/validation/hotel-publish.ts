import { validatePartnerListing, type QualityCheckResult, type QualityIssue } from "@/lib/validation/partner-quality";
import { isPlaceholderImage } from "@/lib/utils/is-placeholder-image";

/**
 * Pre-publish completeness check for hotels — extends the shared Partner
 * Production Quality System rules (validatePartnerListing) with the
 * hotel-specific requirements a hotel page needs to be honest and usable:
 * a real cover photo, a real map pin, check-in/out times, at least one room,
 * and every room priced with a known occupancy. Pure function (no DB
 * access), so it runs both server-side as the authoritative publish gate
 * (lib/actions/admin.ts) and in the admin preview for display.
 *
 * Saving a DRAFT never runs this — incomplete drafts are allowed by design.
 */

/** The hotel form's default map position (city centre) — a hotel still
 * sitting exactly on it has not had its real location set. */
const DEFAULT_FORM_COORDS = { lat: 9.5624, lng: 44.065 };

export interface HotelPublishInput {
  name: string | null | undefined;
  short_description: string | null | undefined;
  description: string | null | undefined;
  address: string | null | undefined;
  phone: string | null | undefined;
  whatsapp?: string | null;
  email?: string | null;
  cover_image: string | null | undefined;
  gallery: unknown;
  lat: number | null | undefined;
  lng: number | null | undefined;
  check_in_time: string | null | undefined;
  check_out_time: string | null | undefined;
  policies?: string | null;
  verification_status?: string | null;
}

export interface HotelRoomPublishInput {
  name: string | null | undefined;
  price_per_night: number | string | null | undefined;
  max_guests: number | null | undefined;
  image?: string | null;
  room_images?: unknown;
  verification_status?: string | null;
}

/** Columns the server-side gate selects — keep in sync with the inputs above. */
export const HOTEL_PUBLISH_COLUMNS =
  "name, short_description, description, address, phone, whatsapp, email, cover_image, gallery, lat, lng, check_in_time, check_out_time, policies, verification_status";
export const ROOM_PUBLISH_COLUMNS = "name, price_per_night, max_guests, image, verification_status, room_images(id)";

export function validateHotelForPublish(hotel: HotelPublishInput, rooms: HotelRoomPublishInput[]): QualityCheckResult {
  const base = validatePartnerListing({
    name: hotel.name,
    description: hotel.description,
    phone: hotel.phone,
    cover_image: hotel.cover_image,
    gallery: hotel.gallery,
    lat: hotel.lat,
    lng: hotel.lng,
  });
  const errors: QualityIssue[] = [...base.errors];
  const warnings: QualityIssue[] = [];

  // Promote the shared checks that a hotel page cannot go live without from
  // warnings to errors; keep the rest as warnings.
  const promoted = new Set(["missingDescription", "missingCoordinates", "coordinatesOutOfRange", "placeholderCoverImage", "noGalleryPhotos"]);
  for (const w of base.warnings) (promoted.has(w.code) ? errors : warnings).push(w);

  if (!hotel.short_description?.trim()) errors.push({ code: "missingShortDescription", message: "Short description is empty." });
  if (!hotel.address?.trim()) errors.push({ code: "missingAddress", message: "Address is empty." });

  if (!hotel.cover_image?.trim()) {
    errors.push({ code: "missingCoverImage", message: "No cover photo. Upload a real, licensed hotel photo." });
  } else if (isPlaceholderImage(hotel.cover_image) && !errors.some((e) => e.code === "placeholderCoverImage")) {
    errors.push({ code: "placeholderCoverImage", message: "Cover image is a generated placeholder, not a real photo." });
  }

  if (hotel.lat != null && hotel.lng != null && hotel.lat === DEFAULT_FORM_COORDS.lat && hotel.lng === DEFAULT_FORM_COORDS.lng) {
    errors.push({ code: "defaultCoordinates", message: "Map pin is still the default city-centre position — set the hotel's real location." });
  }

  if (!hotel.check_in_time?.trim()) errors.push({ code: "missingCheckIn", message: "Check-in time is not set." });
  if (!hotel.check_out_time?.trim()) errors.push({ code: "missingCheckOut", message: "Check-out time is not set." });

  if (hotel.verification_status !== "verified") {
    errors.push({
      code: "hotelNotVerified",
      message: "Hotel data is not marked as verified with the hotel yet (Data verification section).",
    });
  }

  if (rooms.length === 0) {
    errors.push({ code: "noRooms", message: "Add at least one room type." });
  }
  rooms.forEach((room, i) => {
    const label = room.name?.trim() || `Room ${i + 1}`;
    if (!room.name?.trim()) errors.push({ code: "roomMissingName", message: `Room ${i + 1} has no name.` });
    const price = room.price_per_night == null ? null : Number(room.price_per_night);
    if (price == null || Number.isNaN(price)) {
      errors.push({ code: "roomMissingPrice", message: `${label}: no confirmed price per night.` });
    } else if (price <= 0) {
      errors.push({ code: "roomInvalidPrice", message: `${label}: price must be greater than 0.` });
    }
    if (room.max_guests == null || room.max_guests < 1) {
      errors.push({ code: "roomMissingOccupancy", message: `${label}: maximum occupancy is not set.` });
    }
    if (room.verification_status !== "verified") {
      errors.push({ code: "roomNotVerified", message: `${label}: room details/price not marked as verified.` });
    }
    const roomImageCount = Array.isArray(room.room_images) ? room.room_images.length : 0;
    if (!room.image && roomImageCount === 0) {
      warnings.push({ code: "roomNoPhotos", message: `${label}: no room photos yet.` });
    }
  });

  if (!hotel.whatsapp?.trim()) warnings.push({ code: "noWhatsapp", message: "No WhatsApp number — the WhatsApp booking button will use the site-wide number." });
  if (!hotel.email?.trim()) warnings.push({ code: "noEmail", message: "No email address." });
  if (!hotel.policies?.trim()) warnings.push({ code: "noPolicies", message: "No hotel-specific policies — the generic policies text will be shown." });

  return { errors, warnings };
}
