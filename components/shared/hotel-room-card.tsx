import Image from "next/image";
import { useTranslations } from "next-intl";
import { BedDouble, Camera, Maximize, Users } from "lucide-react";
import { amenityIcon } from "@/lib/utils/amenity-icon";
import { knownRoomAmenities, ROOM_AMENITY_ICON } from "@/lib/config/room-amenities";
import { HotelBookNowButton } from "@/components/shared/hotel-book-now-button";
import { formatDate } from "@/lib/i18n/format-date";
import type { HotelBookingCta } from "@/lib/utils/booking-cta";
import type { Locale } from "@/lib/i18n/config";
import type { HotelRoom } from "@/types";

export function HotelRoomCard({
  room,
  allRooms,
  locale,
  hotelId,
  hotelName,
  hotelRating,
  bookingCta,
  /** Opt-in, larger presentation for the promoted "Rooms & Suites" showcase
   * (the room becomes the star of the page, not a card in a lower section)
   * — taller photo, no other layout change. Default (unset) keeps every
   * existing caller's compact card exactly as before. */
  size = "default",
  /** Presentation mode only (admin showcase): a dark, named placeholder in
   * place of the light "photos coming soon" box, plus explicit "to be
   * confirmed" lines for unverified bed/amenity details. Default off, so
   * public hotel pages are unchanged. */
  premiumPlaceholder = false,
}: {
  room: HotelRoom;
  /** The hotel's full room list — the modal needs every option even when
   * launched from one specific room's card, so it can preselect that room
   * while still letting the guest switch to another. */
  allRooms: HotelRoom[];
  locale: Locale;
  hotelId: string;
  hotelName: string;
  hotelRating?: number;
  bookingCta: HotelBookingCta;
  size?: "default" | "large";
  premiumPlaceholder?: boolean;
}) {
  const th = useTranslations("hotelDetail");
  const tra = useTranslations("roomAmenities");
  const hasImage = Boolean(room.image);
  const roomAmenities = knownRoomAmenities(room.amenities);
  const currency = room.currency ?? "USD";
  const formatPrice = (n: number) => (currency === "USD" ? `$${n}` : `${n} ${currency}`);

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-3xl border border-ink/8 bg-white shadow-[0_6px_20px_rgba(20,30,45,0.06)] transition-all duration-300 ease-premium hover:-translate-y-1 hover:shadow-[0_12px_32px_rgba(20,30,45,0.1)] dark:border-white/10 dark:bg-white/[0.04]">
      <div className={`relative shrink-0 overflow-hidden ${size === "large" ? "h-52 sm:h-64" : "h-44 sm:h-48"}`}>
        {hasImage ? (
          <Image src={room.image!} alt={room.name} fill sizes="(max-width: 767px) 90vw, 420px" className="object-cover" />
        ) : premiumPlaceholder ? (
          // Presentation-mode placeholder: typographic only (no photo, stock
          // or generated) and labelled as awaiting authorized photography.
          <div className="relative isolate flex h-full w-full flex-col justify-between overflow-hidden bg-navy p-5 text-white">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
              <div className="absolute -end-10 -top-10 h-40 w-40 rounded-full bg-primary/25 blur-2xl" />
              <div className="absolute inset-0 opacity-[0.07] [background-image:repeating-linear-gradient(135deg,#fff_0_1px,transparent_1px_22px)]" />
            </div>
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-primary-200">
              <Camera size={11} aria-hidden="true" /> {th("roomPhotoPending")}
            </span>
            <div>
              {/* Hotel name (not the room name — that is the card title right below). */}
              <p dir="auto" className="font-display text-lg font-semibold leading-tight text-white/90 sm:text-xl">{hotelName}</p>
              <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary-200/80">Go Hargeisa</p>
            </div>
          </div>
        ) : (
          // Honest, explicit state — never a silent blank/generic box. No
          // verified per-room photography exists for this room; nothing is
          // invented or borrowed from another room/listing to fill the slot.
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-primary/15 via-secondary/10 to-primary/5 dark:from-primary/20 dark:via-secondary/20 dark:to-white/5">
            <Camera size={28} strokeWidth={1.5} className="text-primary/40" aria-hidden="true" />
            <span className="text-xs font-semibold text-primary/50">{th("roomPhotosComingSoon")}</span>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-4 p-5">
        <h3 className={`font-display font-bold text-ink dark:text-white ${size === "large" ? "text-xl" : "text-lg"}`}>{room.name}</h3>

        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-ink/60 dark:text-sand/60">
          {room.sizeSqm && (
            <span className="inline-flex items-center gap-1.5">
              <Maximize size={14} className="text-primary" aria-hidden="true" />
              {room.sizeSqm} m²
            </span>
          )}
          {/* maxGuests 0 = occupancy not verified yet — shown as nothing, never a guess. */}
          {room.maxGuests > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <Users size={14} className="text-primary" aria-hidden="true" />
              {th("roomGuests", { count: room.maxGuests })}
            </span>
          )}
          {(room.bedCount || room.bedType) && (
            <span className="inline-flex items-center gap-1.5">
              <BedDouble size={14} className="text-primary" aria-hidden="true" />
              {room.bedCount ? th("roomBeds", { count: room.bedCount }) : null}
              {room.bedCount && room.bedType ? " · " : null}
              {room.bedType}
            </span>
          )}
          {premiumPlaceholder && !room.bedCount && !room.bedType && (
            <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
              <BedDouble size={14} aria-hidden="true" />
              {th("bedConfigPending")}
            </span>
          )}
        </div>

        {premiumPlaceholder && roomAmenities.length === 0 && (
          <p className="text-xs text-ink/50 dark:text-sand/50">{th("roomAmenitiesPending")}</p>
        )}

        {roomAmenities.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {roomAmenities.map((code) => {
              const Icon = ROOM_AMENITY_ICON[code];
              return (
                <li
                  key={code}
                  className="inline-flex items-center gap-1 rounded-full bg-primary/8 px-2.5 py-1 text-[11px] font-medium text-ink/75 dark:bg-white/10 dark:text-sand/75"
                >
                  <Icon size={11} className="text-primary" aria-hidden="true" />
                  {tra(code)}
                </li>
              );
            })}
          </ul>
        )}

        {room.features.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {room.features.map((f) => {
              const Icon = amenityIcon(f);
              return (
                <li
                  key={f}
                  className="inline-flex items-center gap-1 rounded-full bg-ink/5 px-2.5 py-1 text-[11px] font-medium text-ink/70 dark:bg-white/10 dark:text-sand/70"
                >
                  <Icon size={11} aria-hidden="true" />
                  {f}
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-auto flex items-center justify-between gap-3 border-t border-ink/8 pt-4 dark:border-white/10">
          <div className="min-w-0">
            {room.pricePerNight ? (
              <>
                <p className="font-display text-xl font-bold text-primary-700">
                  <span dir="ltr">{formatPrice(room.pricePerNight)}</span>
                  <span className="ms-1 text-xs font-medium text-ink/50 dark:text-sand/50">{th("perNight")}</span>
                </p>
                {/* A price is only "hotel-confirmed" once the room is marked
                    verified; anything else is a price the hotel (or a booking
                    platform) published online — never presented as confirmed. */}
                {room.verificationStatus !== "verified" && (
                  <p className="mt-0.5 text-[11px] font-medium leading-snug text-amber-700 dark:text-amber-300">
                    {th("publishedOnlinePending")}
                  </p>
                )}
                {room.priceUpdatedAt && (
                  <p className="mt-0.5 text-[11px] leading-snug text-ink/45 dark:text-sand/45">
                    {th("priceUpdated", {
                      date: formatDate(room.priceUpdatedAt, locale, {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                        timeZone: "Africa/Mogadishu",
                      }),
                    })}
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm font-semibold text-ink/40 dark:text-sand/40">{th("contactForPricing")}</p>
            )}
          </div>

          <HotelBookNowButton
            cta={bookingCta}
            locale={locale}
            hotelId={hotelId}
            hotelName={hotelName}
            hotelRating={hotelRating}
            rooms={allRooms}
            preselectedRoomId={room.id}
            // min-h + wrapping (not a fixed h-10): longer CTA labels such as
            // "Book on Official Website" wrap inside the pill instead of being clipped.
            className="inline-flex min-h-10 max-w-[60%] shrink-0 items-center justify-center gap-1 rounded-full bg-primary px-4 py-2 text-center text-sm font-semibold leading-tight text-white transition-colors hover:bg-primary-700"
            iconSize={13}
          />
        </div>
      </div>
    </div>
  );
}
