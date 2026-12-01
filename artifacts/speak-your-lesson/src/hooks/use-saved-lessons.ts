import { cleanLessonXray } from "@/lib/lesson-xray";
/**
 * Lesson library — persists to localStorage so lessons survive tab switches
 * and page refreshes. The storage layer is isolated here so it can be swapped
 * for Supabase (or any other backend) without touching any component code.
 */

import { useState, useCallback } from "react";
import type { LessonPlan } from "@workspace/api-client-react";
import type { LessonTiming } from "@/lib/lesson-timing";
import type { PlanningDiagnosis } from "@/lib/planning-diagnosis";

const STORAGE_KEY = "scaffold-lesson-library";

export interface SavedLesson {
  id: string;
  savedAt: string;
  title: string;
  gradeLevel: string;
  languageSupportLevel: string;
  topic: string;
  unitProfile?: string;
  planningDiagnosis?: PlanningDiagnosis;
  lessonTiming?: LessonTiming;
  lesson: LessonPlan;
}

function readFromStorage(): SavedLesson[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SavedLesson[]).map(entry => ({ ...entry, lesson: cleanLessonXray(entry.lesson) })) : [];
  } catch {
    return [];
  }
}

function writeToStorage(lessons: SavedLesson[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lessons));
  } catch {
    // localStorage may be full or unavailable (e.g. private browsing)
  }
}

export function useSavedLessons() {
  const [lessons, setLessons] = useState<SavedLesson[]>(readFromStorage);

  const mergeRemote = useCallback((remoteLessons: SavedLesson[]): void => {
    setLessons((previous) => {
      const merged = new Map(previous.map((lesson) => [lesson.id, lesson]));
      for (const lesson of remoteLessons)
        merged.set(lesson.id, {
          ...lesson,
          lessonTiming:
            lesson.lessonTiming ?? merged.get(lesson.id)?.lessonTiming,
        });
      const next = [...merged.values()].sort(
        (a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime(),
      );
      writeToStorage(next);
      return next;
    });
  }, []);

  const save = useCallback(
    (
      lesson: LessonPlan,
      meta: {
        gradeLevel: string;
        languageSupportLevel: string;
        topic: string;
        unitProfile?: string;
        planningDiagnosis?: PlanningDiagnosis;
        lessonTiming?: LessonTiming;
      },
    ): string => {
      const entry: SavedLesson = {
        id: crypto.randomUUID(),
        savedAt: new Date().toISOString(),
        title: lesson.title,
        gradeLevel: meta.gradeLevel,
        languageSupportLevel: meta.languageSupportLevel,
        topic: meta.topic,
        unitProfile: meta.unitProfile,
        planningDiagnosis: meta.planningDiagnosis,
        lessonTiming: meta.lessonTiming,
        lesson,
      };
      setLessons((prev) => {
        const next = [entry, ...prev];
        writeToStorage(next);
        return next;
      });
      return entry.id;
    },
    [],
  );

  const remove = useCallback((id: string): void => {
    setLessons((prev) => {
      const next = prev.filter((l) => l.id !== id);
      writeToStorage(next);
      return next;
    });
  }, []);

  const update = useCallback(
    (
      id: string,
      changes: Partial<
        Pick<
          SavedLesson,
          "title" | "topic" | "planningDiagnosis" | "lesson" | "lessonTiming"
        >
      >,
    ): void => {
      setLessons((prev) => {
        const next = prev.map((entry) =>
          entry.id === id ? { ...entry, ...changes } : entry,
        );
        writeToStorage(next);
        return next;
      });
    },
    [],
  );

  const duplicate = useCallback((entry: SavedLesson): SavedLesson => {
    const title = `${entry.lesson.title} — Copy`;
    const copy: SavedLesson = {
      ...entry,
      id: crypto.randomUUID(),
      savedAt: new Date().toISOString(),
      title,
      lesson: { ...entry.lesson, title },
    };
    setLessons((prev) => {
      const next = [copy, ...prev];
      writeToStorage(next);
      return next;
    });
    return copy;
  }, []);

  return { lessons, save, update, duplicate, remove, mergeRemote };
}
