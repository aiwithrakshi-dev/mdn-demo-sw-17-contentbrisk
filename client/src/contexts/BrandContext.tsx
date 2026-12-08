import { trpc } from "@/lib/trpc";
import type { BrandListItem } from "@/lib/types";
import * as React from "react";

type BrandList = BrandListItem[];
type BrandItem = BrandListItem;

type Ctx = {
  brands: BrandList;
  brand: BrandItem | null;
  brandId: number | null;
  setBrandId: (id: number) => void;
  loading: boolean;
};

const BrandContext = React.createContext<Ctx | null>(null);
const KEY = "cb_brand";

export function BrandProvider({ children }: { children: React.ReactNode }) {
  const q = trpc.brands.list.useQuery(undefined, { staleTime: 15_000 });
  const [stored, setStored] = React.useState<number | null>(() => {
    const v = Number(localStorage.getItem(KEY));
    return Number.isFinite(v) && v > 0 ? v : null;
  });
  const list = q.data ?? [];
  const brand = list.find(b => b.id === stored) ?? list[0] ?? null;

  React.useEffect(() => {
    if (brand && brand.id !== stored) {
      setStored(brand.id);
      localStorage.setItem(KEY, String(brand.id));
    }
  }, [brand, stored]);

  const setBrandId = React.useCallback((id: number) => {
    setStored(id);
    localStorage.setItem(KEY, String(id));
  }, []);

  return (
    <BrandContext.Provider value={{ brands: list, brand, brandId: brand?.id ?? null, setBrandId, loading: q.isLoading }}>
      {children}
    </BrandContext.Provider>
  );
}

export function useBrand() {
  const ctx = React.useContext(BrandContext);
  if (!ctx) throw new Error("useBrand must be used inside BrandProvider");
  return ctx;
}
