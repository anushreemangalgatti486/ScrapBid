import { type ClassValue } from "clsx"

export function cn(...classes: (string | boolean | undefined | null | any)[]) {
  return classes.filter(Boolean).join(" ");
}
