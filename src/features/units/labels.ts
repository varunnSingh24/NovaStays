/** Property labels shared by the admin and the public site. No zod here, so public pages stay light. */
export const UNIT_TYPES = ["STUDIO", "ONE_BHK", "TWO_BHK", "THREE_BHK", "PENTHOUSE", "OTHER"] as const;
export const UNIT_TYPE_LABEL: Record<(typeof UNIT_TYPES)[number], string> = {
  STUDIO: "Studio",
  ONE_BHK: "1 BHK",
  TWO_BHK: "2 BHK",
  THREE_BHK: "3 BHK",
  PENTHOUSE: "Penthouse",
  OTHER: "Other",
};
export const PLACE_CATEGORIES = ["AIRPORT", "RAIL", "BUSINESS", "CAFE", "DINING", "HOSPITAL", "LANDMARK", "OTHER"] as const;
