import media from "./media.json";

type Name = Exclude<keyof typeof media, "reception-walk">;

/** Salon photos to fall back on per category when a service has no image of its own. */
const BY_CATEGORY: Record<string, Name[]> = {
  "spa-therapies": ["room-buddha", "room-wine", "room-drapes", "room-rose", "room-soft", "room-buddha", "room-wine", "room-drapes"],
  "combo-packages": ["room-rose", "room-soft", "room-drapes", "room-wine", "room-buddha"],
};
const ALL: Name[] = ["room-buddha", "lounge", "room-wine", "reception-mirror", "room-drapes", "fountain", "room-rose", "reception"];

export function serviceImage(image: string | null, categorySlug: string | undefined, index: number) {
  if (image) return image;
  const list = (categorySlug && BY_CATEGORY[categorySlug]) || ALL;
  return media[list[index % list.length]].src;
}
