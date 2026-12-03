export type ClubEvent = {
  id?: string;
  slug?: string;
  date: string;
  startsAt?: string;
  endsAt?: string | null;
  location?: string | null;
  title: string;
  titleAr: string;
  description: string;
  descriptionAr: string;
  coverImage?: string | null;
  status: "Upcoming" | "Recent";
  statusAr: "قادم" | "حديث";
};

// Add confirmed club events here; no unverified event details are shown as fact.
export const events: ClubEvent[] = [];
