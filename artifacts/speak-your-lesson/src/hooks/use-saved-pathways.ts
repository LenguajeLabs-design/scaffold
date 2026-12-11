import { useCallback, useEffect, useState } from "react";
import type { AccountUnit, LanguagePathway } from "@workspace/api-client-react";
import { languagePathwaySchema } from "@workspace/api-zod";

const key = "scaffold-pathway-library";
const changed = "scaffold-pathways-changed";
export interface BrowserPathway extends AccountUnit {
  accountOwner?: string;
  pendingSync?: boolean;
}
function read(): BrowserPathway[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.flatMap((item) => {
      const parsed = languagePathwaySchema.safeParse(item?.pathway);
      if (!parsed.success || typeof item.savedAt !== "string") return [];
      return [
        {
          id: parsed.data.id,
          title: parsed.data.title,
          gradeLevel: parsed.data.gradeLevel,
          savedAt: item.savedAt,
          pathway: parsed.data,
          ...(typeof item.accountOwner === "string"
            ? { accountOwner: item.accountOwner }
            : {}),
          ...(item.pendingSync === true ? { pendingSync: true } : {}),
        },
      ];
    });
  } catch {
    return [];
  }
}
function write(entries: BrowserPathway[]) {
  // Throw on unavailable/full storage: keep the open editor and offer retry.
  localStorage.setItem(key, JSON.stringify(entries));
  window.dispatchEvent(new Event(changed));
}
export function clearSavedPathways() {
  write([]);
}

export function useSavedPathways() {
  const [pathways, setPathways] = useState(read);
  useEffect(() => {
    const refresh = () => setPathways(read());
    window.addEventListener(changed, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(changed, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  const save = useCallback(
    (pathway: LanguagePathway, accountOwner?: string, pendingSync = false) => {
      const entry = {
        id: pathway.id,
        title: pathway.title,
        gradeLevel: pathway.gradeLevel,
        savedAt: new Date().toISOString(),
        pathway,
        accountOwner,
        pendingSync,
      };
      write([entry, ...read().filter((p) => p.id !== pathway.id)]);
    },
    [],
  );
  const remove = useCallback((id: string) => {
    write(read().filter((p) => p.id !== id));
  }, []);
  const merge = useCallback((remote: AccountUnit[], accountOwner: string) => {
    const previous = read();
    const remoteIds = new Set(remote.map((p) => p.id));
    const next = new Map(
      previous
        .filter((p) => p.accountOwner !== accountOwner || remoteIds.has(p.id))
        .map((p) => [p.id, p]),
    );
    for (const entry of remote) {
      if (!languagePathwaySchema.safeParse(entry.pathway).success) continue;
      const local = next.get(entry.id);
      next.set(
        entry.id,
        local?.pendingSync ? local : { ...entry, accountOwner },
      );
    }
    const entries = [...next.values()].sort(
      (a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt),
    );
    try {
      write(entries);
    } catch {
      setPathways(entries);
    }
  }, []);
  return { pathways, save, remove, merge };
}
