import type { FacilityColor } from "../watch.config";

// Tailwind는 코드에 그대로 적힌 클래스만 만들므로 색마다 클래스를 다 적어 둔다.
export const PALETTE: Record<FacilityColor, { dot: string; border: string; soft: string; text: string }> = {
  green: { dot: "bg-emerald-500", border: "border-emerald-500", soft: "bg-emerald-500/10", text: "text-emerald-700 dark:text-emerald-300" },
  blue: { dot: "bg-sky-500", border: "border-sky-500", soft: "bg-sky-500/10", text: "text-sky-700 dark:text-sky-300" },
  violet: { dot: "bg-violet-500", border: "border-violet-500", soft: "bg-violet-500/10", text: "text-violet-700 dark:text-violet-300" },
  orange: { dot: "bg-orange-500", border: "border-orange-500", soft: "bg-orange-500/10", text: "text-orange-700 dark:text-orange-300" },
  rose: { dot: "bg-rose-500", border: "border-rose-500", soft: "bg-rose-500/10", text: "text-rose-700 dark:text-rose-300" },
  indigo: { dot: "bg-indigo-500", border: "border-indigo-500", soft: "bg-indigo-500/10", text: "text-indigo-700 dark:text-indigo-300" },
  teal: { dot: "bg-teal-500", border: "border-teal-500", soft: "bg-teal-500/10", text: "text-teal-700 dark:text-teal-300" },
};

export function paletteOf(color: FacilityColor | undefined) {
  return PALETTE[color ?? "green"];
}
