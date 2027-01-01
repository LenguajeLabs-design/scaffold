import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { LessonPlan, PlanSettings, AccountUnit, LanguagePathway } from "@workspace/api-client-react";
import { clearCredential, getCredential, setCredential } from "@/lib/auth-session";
import { resolveApiUrl } from "@/lib/api-base-url";
import { getStoredAccessCode } from "@/hooks/use-access-code";

export interface AccountLesson {
  id: string;
  savedAt: string;
  title: string;
  gradeLevel: string;
  languageSupportLevel: string;
  topic: string;
  unitProfile?: string;
  lesson: LessonPlan;
  planSettings?: PlanSettings;
}

interface AccountProfile {
  id?: string;
  email: string;
  marketingOptIn: boolean;
}

interface AccountSessionValue {
  account: AccountProfile | null;
  lessons: AccountLesson[];
  units: AccountUnit[];
  unitsLoaded: boolean;
  loadUnits: () => Promise<void>;
  saveUnit: (pathway: LanguagePathway) => Promise<AccountUnit>;
  deleteUnit: (id: string) => Promise<void>;
  isLoading: boolean;
  error: string | null;
  signIn: (credential: string) => Promise<AccountProfile & { lessonIds: string[] }>;
  saveLesson: (input: {
    lesson: AccountLesson;
    marketingOptIn?: boolean;
  }) => Promise<AccountLesson>;
  signOut: () => void;
  deleteLessons: (id?: string, localIds?: string[]) => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const AccountSessionContext = createContext<AccountSessionValue | null>(null);

async function parseResponse(response: Response): Promise<Record<string, unknown>> {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof body === "object" && body && "error" in body && typeof body.error === "string"
        ? body.error
        : "Your account could not be reached. Please try again.",
    );
  }
  return body as Record<string, unknown>;
}

function accountHeaders(token: string): Record<string, string> {
  const accessCode = getStoredAccessCode();
  return {
    Authorization: `Bearer ${token}`,
    ...(accessCode ? { "X-Scaffold-Access-Code": accessCode } : {}),
  };
}

export function AccountSessionProvider({ children }: { children: React.ReactNode }) {
  const [account, setAccount] = useState<AccountProfile | null>(null);
  const [lessons, setLessons] = useState<AccountLesson[]>([]);
  const [units, setUnits] = useState<AccountUnit[]>([]);
  const [unitsLoaded, setUnitsLoaded] = useState(false);
  const unitLoadRevision = useRef(0);
  const unitAccountOwner = useRef<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saveQueues = useRef(new Map<string, Promise<unknown>>());
  const deletedIds = useRef(new Set<string>());
  const deletionQueue = useRef<Promise<unknown>>(Promise.resolve());

  const loadAccount = useCallback(async (token: string): Promise<AccountProfile & { lessonIds: string[] }> => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch(resolveApiUrl("/api/account/lessons"), {
        headers: accountHeaders(token),
        signal: AbortSignal.timeout(30_000),
      });
      const body = await parseResponse(response);
      const nextAccount = body.account as AccountProfile;
      const nextLessons = Array.isArray(body.lessons) ? (body.lessons as AccountLesson[]) : [];
      if (getCredential() !== token) throw new Error("Your sign-in changed. Please try again.");
      if (unitAccountOwner.current !== nextAccount.id) {
        unitAccountOwner.current = nextAccount.id;
        unitLoadRevision.current++;
        setUnits([]); setUnitsLoaded(false);
        for (const id of deletedIds.current) if (id.startsWith("unit:")) deletedIds.current.delete(id);
      }
      setAccount(nextAccount);
      setLessons(nextLessons.filter(item => !deletedIds.current.has(item.id)));
      return { ...nextAccount, lessonIds: nextLessons.map(item => item.id) };
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Your account could not be reached. Please try again.";
      setError(message);
      throw caught;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const signIn = useCallback(async (token: string) => {
    setCredential(token);
    return loadAccount(token);
  }, [loadAccount]);

  const saveLesson = useCallback(async ({ lesson, marketingOptIn = false }: {
    lesson: AccountLesson;
    marketingOptIn?: boolean;
  }) => {
    const token = getCredential();
    if (!token) throw new Error("Sign in with Google before saving this lesson.");
    if (deletedIds.current.has(lesson.id)) throw new Error("This plan was deleted. Create a new plan to save again.");
    setIsLoading(true);
    setError(null);
    try {
      const previous = Promise.allSettled([saveQueues.current.get(lesson.id) ?? Promise.resolve(), deletionQueue.current]);
      const pending = previous.catch(() => {}).then(async () => {
        if (getCredential() !== token) throw new Error("Your sign-in changed. Please try again.");
        if (deletedIds.current.has(lesson.id)) throw new Error("This plan was deleted.");
        const response = await fetch(resolveApiUrl("/api/account/lessons"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...accountHeaders(token),
          },
          body: JSON.stringify({ ...lesson, marketingOptIn }),
          signal: AbortSignal.timeout(30_000),
        });
        return parseResponse(response);
      }).finally(() => {
        if (saveQueues.current.get(lesson.id) === pending) saveQueues.current.delete(lesson.id);
      });
      saveQueues.current.set(lesson.id, pending);
      const body = await pending;
      if (getCredential() !== token) throw new Error("Your sign-in changed. Please try again.");
      const saved = body.lesson as AccountLesson;
      setAccount(body.account as AccountProfile);
      if (!deletedIds.current.has(saved.id)) setLessons((previous) => [saved, ...previous.filter((item) => item.id !== saved.id)]);
      return saved;
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Your lesson could not be saved. Please try again.";
      setError(message);
      throw caught;
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Unit requests share the lesson deletion queue so a late save cannot undo
  // "delete all". Loading is explicit; ordinary lesson screens need no unit fetch.
  const loadUnits = useCallback(async () => {
    const token = getCredential();
    if (!token) return;
    const revision = unitLoadRevision.current;
    const response = await fetch(resolveApiUrl("/api/account/units"), {
      headers: accountHeaders(token), signal: AbortSignal.timeout(30_000),
    });
    const body = await parseResponse(response);
    if (getCredential() !== token || revision !== unitLoadRevision.current) return;
    setUnits((Array.isArray(body.units) ? body.units as AccountUnit[] : []).filter(u => !deletedIds.current.has(`unit:${u.id}`)));
    setUnitsLoaded(true);
  }, []);

  const saveUnit = useCallback(async (pathway: LanguagePathway) => {
    const token = getCredential();
    if (!token) throw new Error("Sign in with Google before saving to your account.");
    unitLoadRevision.current++;
    const key = `unit:${pathway.id}`;
    const previous = Promise.allSettled([saveQueues.current.get(key) ?? Promise.resolve(), deletionQueue.current]);
    const pending = previous.then(async () => {
      if (getCredential() !== token) throw new Error("Your sign-in changed. Please try again.");
      if (deletedIds.current.has(key)) throw new Error("This pathway was deleted. Start a new pathway to save again.");
      const response = await fetch(resolveApiUrl("/api/account/units"), {
        method: "POST", headers: { "Content-Type": "application/json", ...accountHeaders(token) },
        body: JSON.stringify({ pathway }), signal: AbortSignal.timeout(30_000),
      });
      return parseResponse(response);
    }).finally(() => { if (saveQueues.current.get(key) === pending) saveQueues.current.delete(key); });
    saveQueues.current.set(key, pending);
    const body = await pending;
    if (getCredential() !== token) throw new Error("Your sign-in changed. Please try again.");
    if (deletedIds.current.has(key)) throw new Error("This pathway was deleted.");
    const saved = body.unit as AccountUnit;
    setUnits(current => [saved, ...current.filter(u => u.id !== saved.id)]);
    return saved;
  }, []);

  const deleteUnit = useCallback(async (id: string) => {
    const token = getCredential();
    if (!token) throw new Error("Sign in again before deleting account pathways.");
    const key = `unit:${id}`;
    const alreadyDeleted = deletedIds.current.has(key);
    deletedIds.current.add(key);
    unitLoadRevision.current++;
    const previous = Promise.allSettled([deletionQueue.current, saveQueues.current.get(key) ?? Promise.resolve()]);
    const pending = previous.then(async () => {
      if (getCredential() !== token) throw new Error("Your sign-in changed. Please try again.");
      const response = await fetch(resolveApiUrl(`/api/account/units/${encodeURIComponent(id)}`), {
        method: "DELETE", headers: accountHeaders(token), signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) await parseResponse(response);
      if (getCredential() !== token) throw new Error("Your sign-in changed. Please try again.");
      setUnits(current => current.filter(u => u.id !== id));
    });
    deletionQueue.current = pending.catch(() => {});
    try { await pending; } catch (error) { if (!alreadyDeleted) deletedIds.current.delete(key); throw error; }
  }, []);

  const deleteLessons = useCallback(async (id?: string, localIds: string[] = []) => {
    const token = getCredential();
    if (!token) throw new Error("Sign in again before deleting account plans.");
    const ids = id ? [id] : [...new Set([...localIds, ...lessons.map(item => item.id), ...units.map(item => `unit:${item.id}`), ...saveQueues.current.keys()])];
    if (!id) unitLoadRevision.current++;
    const newlyDeleted = ids.filter(item => !deletedIds.current.has(item));
    ids.forEach(item => deletedIds.current.add(item));
    // Snapshot existing queues before installing this deletion. Later saves
    // wait for deletion, and old saves for these IDs cannot recreate a row.
    const previous = Promise.allSettled([deletionQueue.current, ...saveQueues.current.values()]);
    const pending = previous.then(async () => {
      if (getCredential() !== token) throw new Error("Your sign-in changed. Please try again.");
      const response = await fetch(resolveApiUrl(`/api/account/lessons${id ? `/${encodeURIComponent(id)}` : ""}`), {
        method: "DELETE", headers: accountHeaders(token), signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) await parseResponse(response);
      if (getCredential() !== token) throw new Error("Your sign-in changed. Please try again.");
      setLessons(current => id ? current.filter(item => item.id !== id) : []);
      if (!id) { setUnits([]); setUnitsLoaded(true); }
    });
    deletionQueue.current = pending.catch(() => {});
    try {
      await pending;
    } catch (caught) {
      newlyDeleted.forEach(item => deletedIds.current.delete(item));
      throw caught;
    }
  }, [lessons, units]);

  const deleteAccount = useCallback(async () => {
    const token = getCredential();
    if (!token) throw new Error("Your sign-in expired. Sign in again, then delete your account.");
    // Let saves already on their way finish first, so none can recreate the
    // account afterwards. Saves started later wait for this deletion, then stop
    // because the sign-in is gone.
    const previous = Promise.allSettled([deletionQueue.current, ...saveQueues.current.values()]);
    const pending = previous.then(async () => {
      if (getCredential() !== token) throw new Error("Your sign-in changed. Please try again.");
      const response = await fetch(resolveApiUrl("/api/account"), {
        method: "DELETE", headers: accountHeaders(token), signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) await parseResponse(response);
      clearCredential();
    });
    deletionQueue.current = pending.catch(() => {});
    await pending;
  }, []);

  const signOut = useCallback(() => {
    clearCredential();
    setAccount(null);
    setLessons([]);
    setUnits([]); setUnitsLoaded(false); unitLoadRevision.current++;
    deletedIds.current.clear();
    setError(null);
  }, []);

  useEffect(() => {
    const handleSignedIn = () => {
      const token = getCredential();
      if (token) void loadAccount(token).catch(() => undefined);
    };
    const handleSignedOut = () => {
      setAccount(null);
      setLessons([]);
      setUnits([]); setUnitsLoaded(false); unitLoadRevision.current++;
    };

    window.addEventListener("scaffold-authenticated", handleSignedIn);
    window.addEventListener("scaffold-signout", handleSignedOut);
    const token = getCredential();
    if (token) void loadAccount(token).catch(() => undefined);

    return () => {
      window.removeEventListener("scaffold-authenticated", handleSignedIn);
      window.removeEventListener("scaffold-signout", handleSignedOut);
    };
  }, [loadAccount]);

  const value = useMemo(
    () => ({ account, lessons, units, unitsLoaded, loadUnits, saveUnit, deleteUnit, isLoading, error, signIn, saveLesson, signOut, deleteLessons, deleteAccount }),
    [account, lessons, units, unitsLoaded, loadUnits, saveUnit, deleteUnit, isLoading, error, signIn, saveLesson, signOut, deleteLessons, deleteAccount],
  );

  return <AccountSessionContext.Provider value={value}>{children}</AccountSessionContext.Provider>;
}

export function useAccountSession(): AccountSessionValue {
  const value = useContext(AccountSessionContext);
  if (!value) throw new Error("useAccountSession must be used inside AccountSessionProvider");
  return value;
}
