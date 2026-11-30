import { useState } from "react";
import type { LessonPlan } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { printStages } from "@/lib/lesson-print-presentation";
import {
  printedTiming,
  readLessonTiming,
  type LessonTiming,
} from "@/lib/lesson-timing";

export type TeacherPrintSettings = {
  includeReasoning: boolean;
  lessonTiming?: LessonTiming;
};
export function LessonPrintOptions({
  lesson,
  lessonTiming,
  onClose,
  onReturnFocus,
  onPrint,
}: {
  lesson: LessonPlan;
  lessonTiming?: LessonTiming;
  onClose: () => void;
  onReturnFocus: () => void;
  onPrint: (settings: TeacherPrintSettings) => void;
}) {
  const [includeReasoning, setIncludeReasoning] = useState(false);
  const [minutes, setMinutes] = useState(() => printedTiming(lessonTiming));
  const stages = printStages.filter(({ key }) => lesson[key]?.trim());
  const total = stages.reduce(
    (sum, { key }) => sum + Number(minutes[key] || 0),
    0,
  );
  const proposed = lessonTiming && {
    lessonLength: lessonTiming.lessonLength,
    stepMinutes: Object.fromEntries(
      stages.map(({ key }) => [
        key,
        /^\d+$/.test(minutes[key] || "") ? Number(minutes[key]) : NaN,
      ]),
    ),
  };
  const validTiming = readLessonTiming(proposed, lesson);
  const valid = !lessonTiming || !!validTiming;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto [overflow-wrap:anywhere] print:hidden"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onReturnFocus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Print teacher plan</DialogTitle>
          <DialogDescription>
            Teaching at a glance, lesson flow, then listening, support and
            notes. Long plans continue onto extra pages.
          </DialogDescription>
        </DialogHeader>
        <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-input p-3 text-sm font-medium">
          <input
            type="checkbox"
            className="h-5 w-5 shrink-0 accent-[var(--scaffold-accent)] focus-visible:outline-2 focus-visible:outline-offset-4"
            checked={includeReasoning}
            onChange={(event) => setIncludeReasoning(event.target.checked)}
          />
          Include reasoning
        </label>
        {lessonTiming ? (
          <fieldset className="min-w-0 space-y-3">
            <legend className="mb-2 text-sm font-semibold">
              Step timing · {lessonTiming.lessonLength} minute lesson
            </legend>
            <p className="text-sm leading-relaxed text-muted-foreground">
              The first split gives the main activity the most time. Change any
              step; the total must match your lesson length. Changes save with
              this plan in this browser when you print.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {stages.map(({ key, label }) => (
                <label className="space-y-1.5 text-sm" key={key}>
                  <span>{label} (minutes)</span>
                  <Input
                    type="number"
                    min="0"
                    max={lessonTiming.lessonLength}
                    step="1"
                    inputMode="numeric"
                    value={minutes[key] ?? ""}
                    onChange={(event) =>
                      setMinutes((current) => ({
                        ...current,
                        [key]: event.target.value,
                      }))
                    }
                    aria-label={`${label} minutes`}
                  />
                </label>
              ))}
            </div>
            <p
              role={valid ? "status" : "alert"}
              className={`text-sm font-semibold ${valid ? "" : "text-destructive"}`}
            >
              {valid
                ? `Step total: ${total} of ${lessonTiming.lessonLength} minutes`
                : `Steps must total ${lessonTiming.lessonLength} minutes. Current total: ${Number.isFinite(total) ? total : "check entries"}.`}
            </p>
          </fieldset>
        ) : (
          <p className="text-sm leading-relaxed text-muted-foreground">
            No schedule will print. To add one, enter a Lesson length beside
            Print first.
          </p>
        )}
        <p className="rounded-xl bg-muted p-3 text-sm leading-relaxed">
          In the browser print settings, turn off{" "}
          <strong>Headers and footers</strong> to remove automatic dates and web
          addresses, such as <span>127.0.0.1</span>. This also works for the
          student page.
        </p>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="h-auto min-h-12 whitespace-normal"
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={!valid}
            className="h-auto min-h-12 whitespace-normal"
            onClick={() =>
              onPrint({ includeReasoning, lessonTiming: validTiming })
            }
          >
            Print teacher plan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
