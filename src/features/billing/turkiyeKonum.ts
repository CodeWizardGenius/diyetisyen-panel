import { useEffect, useState } from "react";

/** İl → ilçeler ve o ildeki vergi daireleri (src/data/turkiye-konum.json). */
export type Il = { plaka: number; ad: string; ilceler: string[]; vergiDaireleri: string[] };

let cache: Promise<Il[]> | null = null;

/** Liste ~50 KB; yalnızca fatura formu açıldığında ayrı parça olarak yüklenir. */
export const loadIller = (): Promise<Il[]> => {
  cache ??= import("../../data/turkiye-konum.json").then((m) => m.default as Il[]);
  return cache;
};

export const useIller = (): Il[] | null => {
  const [iller, setIller] = useState<Il[] | null>(null);
  useEffect(() => {
    let alive = true;
    void loadIller().then((list) => {
      if (alive) setIller(list);
    });
    return () => {
      alive = false;
    };
  }, []);
  return iller;
};

const norm = (value: string): string => value.trim().toLocaleLowerCase("tr-TR");

/** Elle girilmiş eski değeri ("istanbul", "İSTANBUL") listedeki yazımla eşler; yoksa "". */
export const matchOption = (options: readonly string[], value: string | null | undefined): string => {
  if (!value) return "";
  const target = norm(value);
  return options.find((option) => norm(option) === target) ?? "";
};
