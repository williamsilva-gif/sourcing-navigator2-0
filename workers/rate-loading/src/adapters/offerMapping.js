// Pure mapping from the Stagehand extraction to the PortalRateOffer contract
// accepted by /result. No browser, no network — unit tested in tests/.
//
// Rule: report only what the portal showed. Anything not captured stays null
// so the backend comparator sends the check to manual review instead of
// passing on an assumption.
export function mapOffer(data, check, pageUrl) {
  const amenities = [];
  if (data.breakfastIncluded === true) amenities.push("breakfast");
  const basis = data.rateBasis === "per_night" || data.rateBasis === "total_stay" ? data.rateBasis : null;
  const text = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return {
    found: Boolean(data.hotelFound && data.available && data.rate != null),
    hotel_found: Boolean(data.hotelFound),
    hotel_name: data.hotelName ?? null,
    currency: text(data.currency),
    rate_amount: data.rate ?? null,
    rate_basis: basis,
    number_of_nights: check.nights ?? null,
    room_type: data.roomType ?? null,
    rate_plan: text(data.rateName),
    rate_code: text(data.rateCode),
    lra: null,
    taxes_included: null,
    refundable: data.refundable ?? null,
    cancellation_text: data.cancellationPolicy ?? null,
    amenities,
    raw_text: null,
    page_url: pageUrl ?? null,
  };
}
