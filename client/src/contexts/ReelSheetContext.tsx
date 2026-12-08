import * as React from "react";

type Ctx = { openReel: (id: number, stage?: number) => void; closeReel: () => void; reelId: number | null; stage: number | null };

export const ReelSheetContext = React.createContext<Ctx | null>(null);

export function useReelSheet() {
  const ctx = React.useContext(ReelSheetContext);
  if (!ctx) throw new Error("useReelSheet must be used inside ReelSheetProvider");
  return ctx;
}
