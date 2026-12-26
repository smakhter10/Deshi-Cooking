import type { ItemContentType } from "../core/types";

const base = import.meta.env.BASE_URL;
export function foodArt(type: ItemContentType): string {
  const extension = type === "lal_cha" || type === "dudh_cha" ? ".webp" : ".png";
  return base + "assets/food/" + type + extension;
}

export function glassArt(dirty: boolean): string {
  return base + "assets/food/" + (dirty ? "dirty_glass" : "clean_glass") + ".webp";
}

export function portraitArt(index: number, staff: boolean): string {
  const name = staff ? (index % 2 === 0 ? "ratan" : "mili") : (index % 2 === 0 ? "guest-indigo" : "guest-ochre");
  return base + "assets/actors/" + name + "-portrait.png";
}

