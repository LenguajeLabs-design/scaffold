import { useSavedPathways, clearSavedPathways } from "@/hooks/use-saved-pathways";
import { LessonCheckIn } from "@/components/LessonCheckIn";
import { WelcomeBack, type CarriedLesson } from "@/components/WelcomeBack";
import { carriedNote, planToAskAbout, withCarriedNote, type LessonObservation } from "@/lib/welcome-back";
import { trackPlanWeek } from "@/lib/plan-weeks";
import { PersonalDetailsReview } from "@/components/PersonalDetailsReview";
import { localPlanningDate, settingsForPlan, timingForPlan, readPlanSettings, type PlanSettings, type PlanCheckIn, type SupportChoice } from "@/lib/plan-settings";
import { createFirstPrintTimer } from "@/lib/first-print-timing";
import { finishLessonXrayEdits, formatLessonXrayForCopy } from "@/lib/lesson-xray";
import { printedTiming, readLessonTiming, type LessonTiming } from "@/lib/lesson-timing";
import { PlannerSteps } from "@/components/PlannerSteps";
import { generationErrorMessage } from "../lib/generation-error";
import React, { useEffect, useState, useRef } from "react";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  useGenerateLessonPlan,
  GenerateLessonPlanBodyGradeLevel,
  GenerateLessonPlanBodyLanguageSupportLevel,
  type LessonPlan,
  type GenerateLessonPlanBody,
} from "@workspace/api-client-react";
import {
  AlertTriangle,
  ArrowDown,
  Loader2,
  Trash2,
  BookMarked,
  CheckCircle2,
  ChevronDown,
  Sparkles,
  BookOpenText,
  Target,
  BookOpenCheck,
  Languages,
  Tags,
  MessageSquareQuote,
  StickyNote,
  LibraryBig,
  Copy,
  Check,
  X,
  Plus,
  ChevronRight,
  Pencil,
  MoreHorizontal,
  Files,
  Share2,
  UserRoundPlus,
  FileText,
  ClipboardPaste,
  UploadCloud,
  type LucideIcon,
} from "lucide-react";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSavedLessons, type SavedLesson } from "@/hooks/use-saved-lessons";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import {
  useAccountSession,
  type AccountLesson,
} from "@/components/account-session";
import {
  DEMO_CLASSROOM_PROBLEM,
  DEMO_LESSON_PLAN,
} from "@/data/demo-lesson";
import { LessonPlanResults } from "@/components/LessonPlanResults";
import { bridgeForCopy } from "@/lib/home-language-bridge";
import { PrintableLesson } from "@/components/PrintableLesson";
import { LessonPrintOptions } from "@/components/LessonPrintOptions";
import { StudentPage } from "@/components/StudentPage";
import { SupportNotes } from "@/components/SupportNotes";
import { judgmentLabel, lessonSupportLabels } from "@/lib/lesson-presentation";
import { GenerationProgress } from "@/components/GenerationProgress";
import { FeedbackInvitation } from "@/components/FeedbackInvitation";
import { trackFunnelEvent } from "@/lib/analytics";
import {
  isLanguage,
  languages as supportedLanguages,
  type Language,
} from "@/data/language-preview/copy";
import { getPreviewLessonPlan } from "@/data/language-preview/demo-plan";
import { decodeSharedPlan } from "@/lib/shared-plan";
import { createShareLink, formatShareExpiry, listShareLinks, openShareLink, shareIdFromUrl, shareLinkUrl, SHARE_LINK_PARAM, turnOffShareLink, type ShareLink } from "@/lib/shared-links";
import {
  SCAFFOLD_ALTERNATIVES,
  type PlanningDiagnosis,
} from "@/lib/planning-diagnosis";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const MAX_NOTES_CHARS = 2000;
const MAX_SOURCE_MATERIAL_CHARS = 8000;
// The experimental language preview must not change the planner's defaults.
const LANGUAGE_PREFERENCES_KEY = "scaffold-planner-languages-v1";

function hasShareParam() {
  const params = new URL(window.location.href).searchParams;
  return params.has("share") || params.has(SHARE_LINK_PARAM);
}

function readLanguagePreferences() {
  try {
    const saved = JSON.parse(
      localStorage.getItem(LANGUAGE_PREFERENCES_KEY) ?? "null",
    ) as { teacher?: unknown; studentMaterials?: unknown } | null;
    return {
      teacher: isLanguage(saved?.teacher) ? saved.teacher : ("en" as Language),
      studentMaterials: isLanguage(saved?.studentMaterials)
        ? saved.studentMaterials
        : ("en" as Language),
    };
  } catch {
    return { teacher: "en" as Language, studentMaterials: "en" as Language };
  }
}

const supportLevelLabels = lessonSupportLabels;

const formSchema = z.object({
  topic: z.string(),
  gradeLevel: z.nativeEnum(GenerateLessonPlanBodyGradeLevel),
  languageSupportLevel: z.nativeEnum(
    GenerateLessonPlanBodyLanguageSupportLevel,
  ),
  notes: z
    .string()
    .max(
      MAX_NOTES_CHARS,
      `Planning notes must be ${MAX_NOTES_CHARS} characters or fewer`,
    ),
  sourceMaterial: z
    .string()
    .max(
      MAX_SOURCE_MATERIAL_CHARS,
      `Lesson material must be ${MAX_SOURCE_MATERIAL_CHARS} characters or fewer`,
    )
    .optional(),
  learnerContext: z.object({
    speaking: z.string().max(300).optional(),
    reading: z.string().max(300).optional(),
    writing: z.string().max(300).optional(),
  }).optional(),
}).superRefine((value, context) => {
  if (value.notes.trim().length < 5 && (value.sourceMaterial?.trim().length ?? 0) < 5) {
    context.addIssue({ code: "custom", path: ["notes"], message: "Planning notes are required when no lesson text is pasted (at least 5 characters)." });
  }
});

function cleanLearnerContext(value?: GenerateLessonPlanBody["learnerContext"]) {
  return Object.fromEntries(Object.entries(value ?? {}).filter(([, entry]) => entry?.trim()).map(([key, entry]) => [key, entry!.trim()]));
}

function topicFromBrief(brief: string): string {
  const normalized = brief.trim().replace(/\s+/g, " ");
  if (!normalized) return "Lesson support";

  const firstThought = normalized.split(/[.!?]/)[0]?.trim() ?? normalized;
  return firstThought.slice(0, 90) || "Lesson support";
}

interface DisplayedLesson {
  lesson: LessonPlan;
  gradeLevel: string;
  languageSupportLevel: string;
  topic: string;
  unitProfile?: string;
  planningDiagnosis?: PlanningDiagnosis;
  lessonTiming?: LessonTiming;
  planSettings?: PlanSettings;
}

function createPlanningDiagnosis(
  lesson: LessonPlan,
  classroomEvidence?: string,
): PlanningDiagnosis {
  const reasoning = lesson.instructionalReasoning;
  return {
    learningGoal: lesson.integratedUnitGoal || lesson.contentObjective,
    languageDemand: lesson.languageObjective,
    likelyBarrier: reasoning?.likelyBarrier || "",
    chosenScaffold: lesson.scaffoldPlan || lesson.warmUp,
    selectedAlternativeIds: [],
    judgmentStatus: reasoning?.judgmentStatus,
    classroomEvidence: reasoning?.classroomEvidence || classroomEvidence?.trim(),
    evidenceToGather: reasoning?.evidenceToGather,
    studentOwnedWork: reasoning?.studentOwnedWork,
    fadeWhen: reasoning?.fadeWhen,
    changeOrIncreaseWhen: reasoning?.changeOrIncreaseWhen,
  };
}

interface HomeProps {
  accessCode: string;
  isDemo: boolean;
}

// Shared plan actions and teacher-review controls.
function formatLessonForCopy(displayed: DisplayedLesson): string {
  const lesson = displayed.lesson;
  const diagnosis =
    displayed.planningDiagnosis ?? createPlanningDiagnosis(lesson);
  const barrierLine = diagnosis.likelyBarrier.trim()
    ? `Likely barrier: ${diagnosis.likelyBarrier}\n\n`
    : "";

  return [
    lesson.title,
    formatLessonXrayForCopy(lesson.lessonXray),
    `${displayed.gradeLevel} · ${supportLevelLabels[displayed.languageSupportLevel] || "Language support"} for this task`,
    lesson.integratedUnitGoal
      ? `INTEGRATED UNIT GOAL\n${lesson.integratedUnitGoal}`
      : null,
    `CONTENT OBJECTIVE\n${lesson.contentObjective}`,
    `LANGUAGE OBJECTIVE\n${lesson.languageObjective}`,
    lesson.languageFunctionObjective
      ? `LANGUAGE FUNCTION\n${lesson.languageFunctionObjective}`
      : null,
    lesson.languageFeatureObjective
      ? `LANGUAGE FEATURE\n${lesson.languageFeatureObjective}`
      : null,
    lesson.scaffoldSummary
      ? `TRY THIS FIRST\n${lesson.scaffoldSummary}`
      : null,
    `SUPPORT NOTES\nLearning goal: ${diagnosis.learningGoal}\n\nLanguage students will use: ${diagnosis.languageDemand}\n\n${barrierLine}Suggested teacher move: ${diagnosis.chosenScaffold}`,
    `BEFORE TEACHING\n${judgmentLabel(diagnosis)}`,
    ...([
      ["classroomEvidence", "CLASSROOM EVIDENCE"],
      ["evidenceToGather", "EVIDENCE TO GATHER"],
      ["studentOwnedWork", "WHAT STUDENTS OWN"],
      ["fadeWhen", "FADE SUPPORT WHEN"],
      ["changeOrIncreaseWhen", "CHANGE OR INCREASE SUPPORT WHEN"],
    ] as const).map(([key, label]) => diagnosis[key] ? `${label}\n${diagnosis[key]}` : null),
    diagnosis.selectedAlternativeIds.length > 0
      ? `KEPT SUPPORT ALTERNATIVES\n${SCAFFOLD_ALTERNATIVES.filter((alternative) => diagnosis.selectedAlternativeIds.includes(alternative.id)).map((alternative) => alternative.title).join("\n")}`
      : null,
    `KEY VOCABULARY\n${lesson.keyVocabulary.join(", ")}`,
    bridgeForCopy(lesson.homeLanguageBridge),
    `SENTENCE FRAMES\n${lesson.sentenceFrames.map((frame, index) => `${index + 1}. ${frame}`).join("\n")}`,
    `WARM-UP\n${lesson.warmUp}`,
    `MAIN ACTIVITY\n${lesson.mainActivity}`,
    `SPEAKING ACTIVITY\n${lesson.speakingActivity}`,
    `EXIT TICKET\n${lesson.exitTicket}`,
    `TEACHER NOTES\n${lesson.teacherNotes}`,
    lesson.scaffoldPlan ? `SCAFFOLD PLAN\n${lesson.scaffoldPlan}` : null,
    lesson.scaffoldFadingPlan
      ? `FADE TOWARD INDEPENDENCE\n${lesson.scaffoldFadingPlan}`
      : null,
    lesson.formativeAssessment
      ? `FORMATIVE ASSESSMENT\n${lesson.formativeAssessment}`
      : null,
  ]
    .filter((section): section is string => Boolean(section))
    .join("\n\n");
}

export default function Home({ accessCode, isDemo }: HomeProps) {
  const { pathways: savedPathways } = useSavedPathways();
  const firstPrint = useRef(createFirstPrintTimer());
  const { lessons, save, update, duplicate, remove, removeAll, mergeRemote } =
    useSavedLessons();
  const {
    account,
    lessons: accountLessons,
    signIn,
    saveLesson: saveAccountLesson,
    error: accountError,
    deleteLessons: deleteAccountLessons,
  } = useAccountSession();
  const rememberedPlan = lessons[0];
  const [rememberedContextDecision, setRememberedContextDecision] = useState<
    "pending" | "keep" | "change"
  >("keep");
  const [languagePreferences, setLanguagePreferences] = useState(
    readLanguagePreferences,
  );
  useEffect(() => {
    try {
      localStorage.setItem(
        LANGUAGE_PREFERENCES_KEY,
        JSON.stringify(languagePreferences),
      );
    } catch {
      // The planner remains usable if browser storage is unavailable.
    }
  }, [languagePreferences]);
  useEffect(() => {
    if (
      !isDemo ||
      hasShareParam()
    ) {
      return;
    }
    setDisplayed((current) => {
      if (!current) return current;
      const lesson = getPreviewLessonPlan(
        languagePreferences.teacher,
        languagePreferences.studentMaterials,
      );
      return {
        ...current,
        lesson,
        planningDiagnosis: {
          ...createPlanningDiagnosis(lesson, DEMO_CLASSROOM_PROBLEM),
          selectedAlternativeIds: current.planningDiagnosis?.selectedAlternativeIds ?? [],
        },
      };
    });
  }, [isDemo, languagePreferences]);
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      topic: "",
      gradeLevel:
        (rememberedPlan?.gradeLevel as GenerateLessonPlanBodyGradeLevel) ??
        GenerateLessonPlanBodyGradeLevel.Grade_3,
      languageSupportLevel:
        (rememberedPlan?.languageSupportLevel as GenerateLessonPlanBodyLanguageSupportLevel) ??
        GenerateLessonPlanBodyLanguageSupportLevel.NUMBER_1,
      notes: "",
      sourceMaterial: "",
      learnerContext: { speaking: "", reading: "", writing: "" },
    },
  });
  const [recoverableDraft, setRecoverableDraft] = useState<
    z.infer<typeof formSchema> | null
  >(null);
  const [planningNotice, setPlanningNotice] = useState<string | null>(null);

  const [carriedLesson, setCarriedLesson] = useState<CarriedLesson | null>(null);
  const [welcomeBackDismissed, setWelcomeBackDismissed] = useState(false);

  function matchFormToPlan(plan: DisplayedLesson) {
    setCarriedLesson(null);
    firstPrint.current.cancel();
    setIsEditingRequest(false);
    const draft = form.getValues();
    if (draft.notes.trim() || draft.sourceMaterial?.trim() || Object.keys(cleanLearnerContext(draft.learnerContext)).length) {
      setRecoverableDraft({ ...draft });
    }
    form.reset({
      gradeLevel: plan.gradeLevel as GenerateLessonPlanBodyGradeLevel,
      languageSupportLevel:
        plan.languageSupportLevel as GenerateLessonPlanBodyLanguageSupportLevel,
      topic: plan.topic,
      notes: "",
      sourceMaterial: "",
      learnerContext: { speaking: "", reading: "", writing: "" },
    });
    setPlanningNotice(
      "Your request matches the opened plan. Add current classroom observations to adapt the support.",
    );
  }

  function restoreUnfinishedDraft() {
    firstPrint.current.cancel();
    if (!recoverableDraft) return;
    form.reset(recoverableDraft);
    setRecoverableDraft(null);
    setPlanningNotice("Your unfinished draft has been restored.");
    setDisplayed(null);
    setSavedId(null);
    setIsSharedPlan(false);
    setIsEditing(false);
    setIsEditingDiagnosis(false);
    clearSharedPlanFromUrl(true);
  }

  const notesValue = form.watch("notes");
  const notesLength = notesValue.length;
  const sourceMaterialValue = form.watch("sourceMaterial") ?? "";
  const sourceMaterialLength = sourceMaterialValue.length;
  const learnerContextValue = form.watch("learnerContext");

  const {
    mutate: generateLessonPlan,
    isPending,
    isError,
    error,
  } = useGenerateLessonPlan({
    mutation: {
      onSuccess: (lesson, variables) =>
        handleGeneratedLesson(lesson, variables.data),
    },
  });
  const [displayed, setDisplayed] = useState<DisplayedLesson | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [feedbackPlanId, setFeedbackPlanId] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [renamingLesson, setRenamingLesson] = useState<SavedLesson | null>(
    null,
  );
  const [renameValue, setRenameValue] = useState("");
  const [deletingLesson, setDeletingLesson] = useState<SavedLesson | null>(
    null,
  );
  const [deletingAll, setDeletingAll] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deletedPlanIds = useRef(new Set<string>());
  const [isSharedPlan, setIsSharedPlan] = useState(false);
  const [shareError, setShareError] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareWarning, setShareWarning] = useState<string | null>(null);
  const [currentShare, setCurrentShare] = useState<ShareLink | null>(null);
  const [otherShares, setOtherShares] = useState<ShareLink[]>([]);
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  const [isSharing, setIsSharing] = useState(false);
  const [turningOffShare, setTurningOffShare] = useState<string | null>(null);
  const [copiedSection, setCopiedSection] = useState<string | null>(null);
  const [showPlanningContext, setShowPlanningContext] = useState(false);
  const [isEditingDiagnosis, setIsEditingDiagnosis] = useState(false);
  const [isEditingRequest, setIsEditingRequest] = useState(false);
  const requestForm = useRef<HTMLFormElement>(null);
  const requestButton = useRef<HTMLButtonElement>(null);
  const printTrigger = useRef<HTMLButtonElement | null>(null);
  const [showPrintOptions, setShowPrintOptions] = useState(false);
  const [teacherPrintSettings, setTeacherPrintSettings] = useState({ includeReasoning: false });
  const [printRequest, setPrintRequest] = useState<{ target: "teacher" | "student"; nextLessonChoice?: SupportChoice } | null>(null);
  useEffect(() => {
    setTeacherPrintSettings({ includeReasoning: false });
    setShowPrintOptions(false);
  }, [displayed?.lesson]);
  const hasDisplayedPlan = Boolean(displayed);
  useEffect(() => {
    if (hasDisplayedPlan) scrollToResults();
  }, [hasDisplayedPlan]);
  useEffect(() => {
    if (isEditingRequest) requestForm.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, [isEditingRequest]);
  useEffect(() => {
    const reset = () => setPrintRequest(null);
    window.addEventListener("afterprint", reset);
    return () => window.removeEventListener("afterprint", reset);
  }, []);
  useEffect(() => {
    if (!printRequest) return;
    const frame = window.requestAnimationFrame(() => {
      firstPrint.current.print(printRequest.target);
      window.print();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [printRequest]);
  const [showSourceMaterials, setShowSourceMaterials] = useState(
    () => new URL(window.location.href).searchParams.get("start") === "materials",
  );
  const [sourceMaterialMode, setSourceMaterialMode] = useState<"paste" | "pdf">(
    "paste",
  );
  const [captureMarketing] = useState(false);
  const [captureNotice, setCaptureNotice] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [isRecentPlansOpen, setIsRecentPlansOpen] = useState(false);
  const currentPlan = useRef(displayed);
  currentPlan.current = displayed;
  const settingsRevisions = useRef(new Map<string, number>());
  const settingsQueues = useRef(new Map<string, Promise<void>>());
  const displayedId = useRef(savedId);
  displayedId.current = savedId;
  const [settingsStatus, setSettingsStatus] = useState<{ id: string; state: "saving" | "saved" | "local" | "error" } | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const usefulMoveTrackedRef = useRef(false);
  const adaptationTrackedRef = useRef(false);

  useEffect(() => {
    if (new URL(window.location.href).searchParams.get("start") !== "materials") {
      return;
    }
    window.setTimeout(() => {
      document
        .getElementById("source-materials")
        ?.scrollIntoView({ block: "start" });
    }, 50);
  }, []);

  // Cooldown state
  const [cooldownSecs, setCooldownSecs] = useState(0);
  const cooldownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (account) mergeRemote(accountLessons.filter(item => !deletedPlanIds.current.has(item.id)) as SavedLesson[], savedId, account.id);
  }, [account, accountLessons, mergeRemote, savedId]);

  useEffect(() => {
    if (savedId && account?.id && !lessons.some(item => item.id === savedId)) {
      setDisplayed(null);
      setSavedId(null);
      setIsEditing(false);
    }
  }, [lessons, savedId, account?.id]);

  useEffect(() => {
    const storedId = shareIdFromUrl();
    const encoded = new URL(window.location.href).searchParams.get("share");
    if (storedId === null && !encoded) return;

    let cancelled = false;
    // Stored links (?s=) can be turned off and expire. Older links (?share=)
    // carry the plan in the URL and keep opening, as before.
    const loading = storedId !== null
      ? openShareLink(storedId).then((result) => result?.plan ?? null)
      : decodeSharedPlan(encoded!);
    loading.then((shared) => {
      if (cancelled) return;
      if (!shared) {
        setShareError(true);
        return;
      }
      setDisplayed(shared);
      matchFormToPlan(shared);
      setSavedId(null);
      setIsEditing(false);
      setIsSharedPlan(true);
      window.setTimeout(scrollToResults, 100);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isDemo || hasShareParam()) {
      return;
    }

    form.reset({
      topic: DEMO_LESSON_PLAN.title,
      gradeLevel: GenerateLessonPlanBodyGradeLevel.Grade_4,
      languageSupportLevel: GenerateLessonPlanBodyLanguageSupportLevel.NUMBER_4,
      notes: DEMO_CLASSROOM_PROBLEM,
      sourceMaterial: "",
      learnerContext: { speaking: "", reading: "", writing: "" },
    });
    setDisplayed({
      lesson: getPreviewLessonPlan(
        languagePreferences.teacher,
        languagePreferences.studentMaterials,
      ),
      gradeLevel: GenerateLessonPlanBodyGradeLevel.Grade_4,
      languageSupportLevel: GenerateLessonPlanBodyLanguageSupportLevel.NUMBER_4,
      topic: DEMO_LESSON_PLAN.title,
      unitProfile: undefined,
      planningDiagnosis: createPlanningDiagnosis(
        getPreviewLessonPlan(
          languagePreferences.teacher,
          languagePreferences.studentMaterials,
        ),
        DEMO_CLASSROOM_PROBLEM,
      ),
    });
    setSavedId(null);
    setIsEditing(false);
    setIsSharedPlan(false);
  }, [isDemo]);

  useEffect(() => {
    try {
      const returnVisitKey = "scaffold-return-visit-v1";
      if (localStorage.getItem(returnVisitKey) === "true") {
        trackFunnelEvent("return_visit", "planner");
      } else {
        localStorage.setItem(returnVisitKey, "true");
      }
    } catch {
      // Analytics must not block planning when storage is unavailable.
    }
  }, []);

  useEffect(() => {
    if (!displayed || usefulMoveTrackedRef.current) return;
    usefulMoveTrackedRef.current = true;
    trackFunnelEvent("first_useful_move_visible", "planner");
  }, [displayed]);

  function startCooldown(secs: number) {
    setCooldownSecs(secs);
    if (cooldownRef.current) clearInterval(cooldownRef.current);
    cooldownRef.current = setInterval(() => {
      setCooldownSecs((s) => {
        if (s <= 1) {
          clearInterval(cooldownRef.current!);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
  }

  function clearSharedPlanFromUrl(clearHash = false) {
    const url = new URL(window.location.href);
    url.searchParams.delete("share");
    url.searchParams.delete(SHARE_LINK_PARAM);
    if (clearHash) url.hash = "";
    window.history.replaceState(
      null,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }

  function scrollToResults() {
    const active = document.activeElement;
    // Result loading can schedule a later reveal. Respect a teacher who has
    // already focused an action or opened a dialog before that callback runs.
    if (document.querySelector('[role="dialog"], [role="alertdialog"]') ||
      (active instanceof HTMLElement && active.closest(".lesson-results") &&
        active.matches('button, input, textarea, select, summary, a[href], [role="button"]'))) return;
    const target = document.querySelector('[data-testid="request-summary"]') || document.querySelector('[data-testid="section-results"]');
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
    document.querySelector<HTMLHeadingElement>('[data-testid="section-results"] h1')?.focus({ preventScroll: true });
  }

  function applyQuickStart(brief: string) {
    form.setValue("notes", brief, { shouldDirty: true, shouldValidate: true });
    form.setValue("topic", topicFromBrief(brief), {
      shouldDirty: true,
      shouldValidate: true,
    });
    window.setTimeout(() => {
      document
        .querySelector<HTMLTextAreaElement>('[data-testid="input-notes"]')
        ?.focus();
    }, 0);
  }

  function buildAccountLesson(): AccountLesson | null {
    if (!displayed || !savedId) return null;
    return {
      id: savedId,
      savedAt: new Date().toISOString(),
      title: displayed.lesson.title,
      gradeLevel: displayed.gradeLevel,
      languageSupportLevel: displayed.languageSupportLevel,
      topic: displayed.topic,
      unitProfile: displayed.unitProfile,
      lesson: displayed.lesson,
      planSettings: settingsForPlan(displayed),
    };
  }

  async function handleAccountCredential(credential: string) {
    const accountLesson = buildAccountLesson();
    if (!accountLesson) return;
    setCaptureError(null);
    setCaptureNotice(null);
    try {
      const signedIn = await signIn(credential);
      if (deletedPlanIds.current.has(accountLesson.id)) return;
      const local = lessons.find(item => item.id === accountLesson.id);
      if (local?.accountOwner && local.accountOwner === signedIn.id && !signedIn.lessonIds.includes(accountLesson.id)) {
        remove(accountLesson.id);
        setDisplayed(null);
        setSavedId(null);
        setCaptureNotice("This plan was deleted from your account on another device.");
        return;
      }
      const latest = currentPlan.current;
      const snapshot = latest && displayedId.current === accountLesson.id ? { ...accountLesson, lesson: latest.lesson, planSettings: settingsForPlan(latest) } : accountLesson;
      const revision = settingsRevisions.current.get(accountLesson.id) ?? 0;
      const saved = await saveAccountLesson({ lesson: snapshot, marketingOptIn: captureMarketing });
      if ((settingsRevisions.current.get(accountLesson.id) ?? 0) === revision) {
        const planSettings = readPlanSettings(saved.planSettings, snapshot.lesson);
        update(accountLesson.id, { settingsPending: false, lessonTiming: undefined, planSettings, accountOwner: signedIn.id });
        setDisplayed(current => current && displayedId.current === accountLesson.id ? { ...current, planSettings, lessonTiming: undefined } : current);
      }
      setCaptureNotice(
        "Saved to your account. You can find this lesson on another device after signing in.",
      );
    } catch (caught) {
      setCaptureError(
        caught instanceof Error
          ? caught.message
          : "We couldn’t save this lesson. Please try again.",
      );
    }
  }

  function continueWithoutSaving() {
    setCaptureNotice(
      "This plan is saved in this browser. Sign in to access it on another device.",
    );
  }

  function onSubmit(values: z.infer<typeof formSchema>) {
    const topic = values.topic.trim() ? values.topic : topicFromBrief(values.notes.trim() || values.sourceMaterial || "");
    const submittedValues = { ...values, topic, learnerContext: cleanLearnerContext(values.learnerContext) };
    if (topic !== values.topic) form.setValue("topic", topic);
    setIsEditingRequest(false);
    trackFunnelEvent("planner_started", "planner");
    setIsEditing(false);
    setIsEditingDiagnosis(false);
    setIsSharedPlan(false);
    setShareError(false);
    clearSharedPlanFromUrl(true);
    setPlanningNotice(null);
    if (isDemo) {
      setSavedId(null);
      setDisplayed({
        lesson: getPreviewLessonPlan(
          languagePreferences.teacher,
          languagePreferences.studentMaterials,
        ),
        gradeLevel: GenerateLessonPlanBodyGradeLevel.Grade_4,
        languageSupportLevel:
          GenerateLessonPlanBodyLanguageSupportLevel.NUMBER_4,
        topic: DEMO_LESSON_PLAN.title,
        planningDiagnosis: createPlanningDiagnosis(
          getPreviewLessonPlan(
            languagePreferences.teacher,
            languagePreferences.studentMaterials,
          ),
          DEMO_CLASSROOM_PROBLEM,
        ),
      });
      return;
    }
    firstPrint.current.start();
    setSavedId(null);
    setDisplayed(null);
    generateLessonPlan({
      data: {
        ...submittedValues,
        teacherGuidanceLanguage: languagePreferences.teacher,
        studentMaterialsLanguage: languagePreferences.studentMaterials,
        accessCode,
      },
    });
  }

  function handleGeneratedLesson(generated: LessonPlan, vals: GenerateLessonPlanBody) {
    const result = { ...generated, studentMaterialsLanguage: vals.studentMaterialsLanguage ?? "en" };
    firstPrint.current.ready();
    setIsEditingRequest(false);
    const currentDraft = form.getValues();
    if (
      currentDraft.gradeLevel !== vals.gradeLevel ||
      currentDraft.languageSupportLevel !== vals.languageSupportLevel ||
      currentDraft.topic !== vals.topic ||
      currentDraft.notes !== vals.notes ||
      (currentDraft.sourceMaterial ?? "") !== (vals.sourceMaterial ?? "") ||
      JSON.stringify(cleanLearnerContext(currentDraft.learnerContext)) !== JSON.stringify(cleanLearnerContext(vals.learnerContext))
    ) {
      // Browsing a saved plan clears its unsaved inputs. Keep the draft that
      // browsing already preserved rather than replacing it with that blank form.
      if (currentDraft.notes.trim() || currentDraft.sourceMaterial?.trim() || Object.keys(cleanLearnerContext(currentDraft.learnerContext)).length) {
        setRecoverableDraft({ ...currentDraft });
      }
      form.reset({
        gradeLevel: vals.gradeLevel,
        languageSupportLevel: vals.languageSupportLevel,
        topic: vals.topic,
        notes: vals.notes,
        sourceMaterial: vals.sourceMaterial ?? "",
        learnerContext: vals.learnerContext ?? { speaking: "", reading: "", writing: "" },
      });
      setPlanningNotice("This plan uses the request you submitted. Your unfinished changes are available to restore.");
    }
    const planningDiagnosis = createPlanningDiagnosis(result, vals.notes);
    setCarriedLesson(null);
    trackPlanWeek(lessons);
    const id = save(result, {
      gradeLevel: vals.gradeLevel,
      languageSupportLevel: vals.languageSupportLevel,
      topic: vals.topic,
      planningDiagnosis,
    });
    setSavedId(id);
    setFeedbackPlanId(id);
    trackFunnelEvent("lesson_generated", "planner");
    trackFunnelEvent("plan_saved", "planner");
    setDisplayed({
      lesson: result,
      gradeLevel: vals.gradeLevel,
      languageSupportLevel: vals.languageSupportLevel,
      topic: vals.topic,
      planningDiagnosis,
    });
    if (account) {
      void saveAccountLesson({
        lesson: {
          id,
          savedAt: new Date().toISOString(),
          title: result.title,
          gradeLevel: vals.gradeLevel,
          languageSupportLevel: vals.languageSupportLevel,
          topic: vals.topic,
          lesson: result,
        },
        marketingOptIn: captureMarketing,
      })
        .then(() => {
          setCaptureNotice(
            "Saved to your account. You can find this lesson on another device after signing in.",
          );
        })
        .catch(() => undefined);
    }
    window.setTimeout(scrollToResults, 50);
  }

  // Parse cooldown from API error
  useEffect(() => {
    if (!error) return;
    firstPrint.current.cancel();
    const msg: string =
      (error as { data?: { error?: string } })?.data?.error ??
      (error as Error)?.message ??
      "";
    const match = msg.match(/wait (\d+) second/);
    if (match) startCooldown(parseInt(match[1], 10));
  }, [error]);

  function viewSavedLesson(entry: SavedLesson) {
    setIsEditing(false);
    setIsSharedPlan(false);
    setShareError(false);
    clearSharedPlanFromUrl(true);
    setSavedId(entry.id);
    setIsEditingDiagnosis(false);
    matchFormToPlan(entry);
    setDisplayed({
      lesson: entry.lesson,
      gradeLevel: entry.gradeLevel,
      languageSupportLevel: entry.languageSupportLevel,
      topic: entry.topic,
      unitProfile: entry.unitProfile,
      planningDiagnosis: entry.planningDiagnosis,
      lessonTiming: readLessonTiming(entry.lessonTiming, entry.lesson),
      planSettings: entry.planSettings,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function syncPlanSettings(id: string, snapshot: DisplayedLesson, patch: PlanSettings, revision: number) {
    if (deletedPlanIds.current.has(id)) return;
    if (!account) { setSettingsStatus({ id, state: "local" }); return; }
    setSettingsStatus({ id, state: "saving" });
    const previous = settingsQueues.current.get(id) ?? Promise.resolve();
    const pending = previous.catch(() => {}).then(async () => {
      if (deletedPlanIds.current.has(id)) return;
      try {
        const saved = await saveAccountLesson({ lesson: {
          id, savedAt: new Date().toISOString(), title: snapshot.lesson.title,
          gradeLevel: snapshot.gradeLevel, languageSupportLevel: snapshot.languageSupportLevel,
          topic: snapshot.topic, unitProfile: snapshot.unitProfile, lesson: snapshot.lesson, planSettings: patch,
        } });
        if (deletedPlanIds.current.has(id) || settingsRevisions.current.get(id) !== revision) return;
        const planSettings = readPlanSettings(saved.planSettings, snapshot.lesson);
        update(id, { planSettings, lessonTiming: undefined, settingsPending: false });
        setDisplayed(current => current && displayedId.current === id ? { ...current, planSettings, lessonTiming: undefined } : current);
        setSettingsStatus({ id, state: "saved" });
      } catch {
        if (!deletedPlanIds.current.has(id) && settingsRevisions.current.get(id) === revision) setSettingsStatus({ id, state: "error" });
      }
    });
    settingsQueues.current.set(id, pending);
  }

  function updatePlanSettings(patch: PlanSettings) {
    if (!displayed) return;
    const planSettings = readPlanSettings({ ...settingsForPlan(displayed), ...patch }, displayed.lesson);
    const next = { ...displayed, planSettings, lessonTiming: undefined };
    setDisplayed(next);
    const id = savedId ?? save(displayed.lesson, {
      gradeLevel: displayed.gradeLevel, languageSupportLevel: displayed.languageSupportLevel,
      topic: displayed.topic, unitProfile: displayed.unitProfile, planningDiagnosis: displayed.planningDiagnosis, planSettings,
    });
    update(id, { planSettings, lessonTiming: undefined, settingsPending: true });
    if (!savedId) { setSavedId(id); displayedId.current = id; }
    if (isSharedPlan) { setIsSharedPlan(false); clearSharedPlanFromUrl(true); }
    const revision = (settingsRevisions.current.get(id) ?? 0) + 1;
    settingsRevisions.current.set(id, revision);
    syncPlanSettings(id, next, planSettings, revision);
  }

  /** Saves the check-in on the last plan and carries it into the next request. */
  function answerWelcomeBack(entry: SavedLesson, choice: SupportChoice, observation?: LessonObservation) {
    if (observation) {
      const checkIn = { choice, date: localPlanningDate() };
      const planSettings = readPlanSettings({ ...settingsForPlan(entry), checkIn }, entry.lesson);
      update(entry.id, { planSettings, lessonTiming: undefined, settingsPending: true });
      const revision = (settingsRevisions.current.get(entry.id) ?? 0) + 1;
      settingsRevisions.current.set(entry.id, revision);
      syncPlanSettings(entry.id, entry, planSettings, revision);
    }
    const note = carriedNote(choice, observation);
    form.setValue("gradeLevel", entry.gradeLevel as GenerateLessonPlanBodyGradeLevel);
    form.setValue("languageSupportLevel", entry.languageSupportLevel as GenerateLessonPlanBodyLanguageSupportLevel);
    if (!form.getValues("topic").trim()) form.setValue("topic", entry.topic);
    form.setValue("notes", withCarriedNote(form.getValues("notes"), note, carriedLesson?.note).slice(0, MAX_NOTES_CHARS));
    setCarriedLesson({ planId: entry.id, choice, observation, note });
    trackFunnelEvent("welcome_back_answered", "planner");
  }

  function changeWelcomeBackAnswer() {
    if (!carriedLesson) return;
    form.setValue("notes", form.getValues("notes").replace(carriedLesson.note, "").trim());
    setCarriedLesson(null);
  }

  function updateLessonTiming(lessonTiming?: LessonTiming) {
    updatePlanSettings({ lessonTimings: lessonTiming ?? null });
  }

  function retrySettingsSync() {
    if (!displayed || !savedId) return;
    const settings = settingsForPlan(displayed);
    const revision = (settingsRevisions.current.get(savedId) ?? 0) + 1;
    settingsRevisions.current.set(savedId, revision);
    syncPlanSettings(savedId, displayed, settings, revision);
  }

  async function copySection(section: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      trackFunnelEvent("support_copied", "planner");
      setCopiedSection(section);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedSection(null), 1800);
    } catch {
      setCopiedSection(null);
    }
  }

  function closeShareDialog() {
    setShareUrl(null);
    setShareWarning(null);
    setCurrentShare(null);
    setOtherShares([]);
    setShareNotice(null);
  }

  async function shareCurrentPlan() {
    if (!displayed || isSharing) return;
    closeShareDialog();
    setIsSharing(true);
    try {
      const share = await createShareLink(displayed);
      setCurrentShare(share);
      setShareUrl(shareLinkUrl(share.id));
      listShareLinks()
        .then((shares) => setOtherShares(shares.filter((item) => item.id !== share.id)))
        .catch(() => setOtherShares([]));
    } catch (error) {
      setShareWarning(error instanceof Error ? error.message : "We couldn’t create a share link. Copy the plan or print it to share it instead.");
    } finally {
      setIsSharing(false);
    }
  }

  async function turnOffShare(share: ShareLink) {
    setTurningOffShare(share.id);
    setShareNotice(null);
    try {
      await turnOffShareLink(share.id);
      if (currentShare?.id === share.id) {
        setCurrentShare(null);
        setShareUrl(null);
        setShareNotice("Link turned off. Anyone who opens it now sees that it no longer works.");
      } else {
        setOtherShares((shares) => shares.filter((item) => item.id !== share.id));
        setShareNotice(`Turned off the link for “${share.title}”.`);
      }
    } catch (error) {
      setShareNotice(error instanceof Error ? error.message : "We couldn’t turn off that link. Try again.");
    } finally {
      setTurningOffShare(null);
    }
  }

  function saveSharedCopy() {
    if (!displayed) return;
    const id = save(displayed.lesson, {
      gradeLevel: displayed.gradeLevel,
      languageSupportLevel: displayed.languageSupportLevel,
      topic: displayed.topic,
      unitProfile: displayed.unitProfile,
      planningDiagnosis: displayed.planningDiagnosis,
      planSettings: settingsForPlan(displayed),
    });
    setSavedId(id);
    trackFunnelEvent("plan_saved", "planner");
    setIsSharedPlan(false);
    clearSharedPlanFromUrl(true);
  }

  function updateLesson(changes: Partial<LessonPlan>) {
    if (!displayed) return;
    const previous = displayed.lesson;
    const lesson = { ...previous, ...changes };
    if (changes.scaffoldPlan !== undefined && changes.scaffoldPlan !== previous.scaffoldPlan && changes.scaffoldSummary === undefined) {
      lesson.scaffoldSummary = undefined;
    }
    const oldDiagnosis = displayed.planningDiagnosis ?? createPlanningDiagnosis(previous);
    const planningDiagnosis = {
      ...oldDiagnosis,
      learningGoal: oldDiagnosis.learningGoal === (previous.integratedUnitGoal || previous.contentObjective)
        ? lesson.integratedUnitGoal || lesson.contentObjective : oldDiagnosis.learningGoal,
      languageDemand: oldDiagnosis.languageDemand === previous.languageObjective
        ? lesson.languageObjective : oldDiagnosis.languageDemand,
      chosenScaffold: oldDiagnosis.chosenScaffold === (previous.scaffoldPlan || previous.warmUp)
        ? lesson.scaffoldPlan || lesson.warmUp : oldDiagnosis.chosenScaffold,
    };
    setDisplayed({ ...displayed, lesson, planningDiagnosis });
    if (savedId) update(savedId, { lesson, title: lesson.title, planningDiagnosis });
    if (changes.homeLanguageBridge && !isDemo && !isSharedPlan) {
      const next = { ...displayed, lesson, planningDiagnosis };
      const id = savedId ?? save(lesson, { ...displayed, planningDiagnosis });
      if (!savedId) { setSavedId(id); displayedId.current = id; }
      update(id, { lesson, settingsPending: true });
      const revision = (settingsRevisions.current.get(id) ?? 0) + 1;
      settingsRevisions.current.set(id, revision);
      syncPlanSettings(id, next, settingsForPlan(next), revision);
    }
  }

  function updatePlanningDiagnosis(changes: Partial<PlanningDiagnosis>) {
    if (!displayed) return;
    const planningDiagnosis = {
      ...(displayed.planningDiagnosis ?? createPlanningDiagnosis(displayed.lesson)),
      ...changes,
    };
    setDisplayed({ ...displayed, planningDiagnosis });
    if (savedId) update(savedId, { planningDiagnosis });
  }

  function toggleEditing() {
    if (!isEditing && !adaptationTrackedRef.current) {
      adaptationTrackedRef.current = true;
      trackFunnelEvent("support_adapted", "planner");
    }
    if (isEditing && displayed) {
      updateLesson({
        lessonXray: finishLessonXrayEdits(displayed.lesson.lessonXray),
        title: displayed.lesson.title.trim() || "Untitled lesson",
        keyVocabulary: displayed.lesson.keyVocabulary
          .map((item) => item.trim())
          .filter(Boolean),
        sentenceFrames: displayed.lesson.sentenceFrames
          .map((item) => item.trim())
          .filter(Boolean),
      });
    }
    setIsEditing((current) => !current);
  }

  function duplicateSavedLesson(entry: SavedLesson) {
    const copy = duplicate(entry);
    viewSavedLesson(copy);
  }

  function beginRename(entry: SavedLesson) {
    setRenamingLesson(entry);
    setRenameValue(entry.lesson.title);
  }

  function confirmRename() {
    if (!renamingLesson) return;
    const title = renameValue.trim();
    if (!title) return;
    const lesson = { ...renamingLesson.lesson, title };
    update(renamingLesson.id, { title, lesson });
    if (savedId === renamingLesson.id && displayed) {
      setDisplayed({ ...displayed, lesson });
    }
    setRenamingLesson(null);
    setRenameValue("");
  }

  function startNewPlan() {
    firstPrint.current.cancel();
    const current = form.getValues();
    form.reset({
      gradeLevel: current.gradeLevel,
      languageSupportLevel: current.languageSupportLevel,
      topic: "",
      notes: "",
      sourceMaterial: "",
      learnerContext: { speaking: "", reading: "", writing: "" },
    });
    setDisplayed(null);
    setPlanningNotice(null);
    setSavedId(null);
    setIsEditing(false);
    setIsEditingDiagnosis(false);
    setRememberedContextDecision("keep");
    adaptationTrackedRef.current = false;
    setIsSharedPlan(false);
    setShareError(false);
    clearSharedPlanFromUrl(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
    window.setTimeout(() => {
      document
        .querySelector<HTMLTextAreaElement>('[data-testid="input-notes"]')
        ?.focus();
    }, 350);
  }

  async function confirmDelete() {
    if (isDeleting || (!deletingLesson && !deletingAll)) return;
    const ids = deletingAll ? lessons.map(item => item.id) : [deletingLesson!.id];
    ids.forEach(id => deletedPlanIds.current.add(id));
    setIsDeleting(true);
    setDeleteError(null);
    let accountDeleted = false;
    try {
      if (account) { await deleteAccountLessons(deletingAll ? undefined : deletingLesson!.id, ids); accountDeleted = true; }
      if (deletingAll) { clearSavedPathways(); removeAll(); } else remove(deletingLesson!.id);
      if (deletingAll || (savedId && ids.includes(savedId))) {
        firstPrint.current.cancel();
        setDisplayed(null);
        currentPlan.current = null;
        setSavedId(null);
        displayedId.current = null;
        setIsEditing(false);
        setPrintRequest(null);
        setSettingsStatus(null);
        setShareUrl(null);
        setCaptureNotice(null);
        clearSharedPlanFromUrl(true);
      }
      setDeletingLesson(null);
      setDeletingAll(false);
      setPlanningNotice("Saved plans deleted, including their check-ins and lesson timings." + (deletingAll ? " Pathways deleted too." : ""));
    } catch (caught) {
      if (!accountDeleted) ids.forEach(id => deletedPlanIds.current.delete(id));
      setDeleteError(accountDeleted ? "Deleted from your account, but this browser could not be cleared. Allow browser storage and try again." : caught instanceof Error ? caught.message : "The plans could not be deleted. Please try again.");
    } finally {
      setIsDeleting(false);
    }
  }

  function formatDate(iso: string) {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }

  const isGenerating = isPending && !isDemo;
  const canSubmit = !isGenerating && cooldownSecs === 0;

  useEffect(() => {
    if (!isGenerating || displayed) return;
    const timer = window.setTimeout(() => {
      document
        .querySelector('[data-testid="generation-progress"]')
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [displayed, isGenerating]);

  const languagePreviewPlan = getPreviewLessonPlan(
    languagePreferences.teacher,
    languagePreferences.studentMaterials,
  );

  const errorMsg = isError ? generationErrorMessage(error) : null;
  const displayedDiagnosis = displayed
    ? displayed.planningDiagnosis ?? createPlanningDiagnosis(displayed.lesson)
    : undefined;

  const welcomeBackPlan = isDemo || displayed || isGenerating || welcomeBackDismissed || hasShareParam()
    ? undefined
    : carriedLesson
      ? lessons.find((entry) => entry.id === carriedLesson.planId)
      : planToAskAbout(lessons);

  return (
    <div className="planner-page text-foreground" data-print-target={printRequest?.target || "teacher"}>
      {displayed && <>
        <PrintableLesson displayed={displayed} diagnosis={displayedDiagnosis!} includeReasoning={teacherPrintSettings.includeReasoning} timings={printedTiming(timingForPlan(displayed))} />
        <StudentPage lesson={displayed.lesson} nextLessonChoice={printRequest?.nextLessonChoice} />
        {showPrintOptions && <LessonPrintOptions lesson={displayed.lesson} lessonTiming={timingForPlan(displayed)} onClose={() => setShowPrintOptions(false)} onReturnFocus={() => printTrigger.current?.focus()} onPrint={(settings) => {
          setTeacherPrintSettings({ includeReasoning: settings.includeReasoning });
          updateLessonTiming(settings.lessonTiming);
          setShowPrintOptions(false);
          setPrintRequest({ target: "teacher" });
        }} />}
      </>}

      <main className="mx-auto max-w-5xl space-y-10 px-5 py-10 sm:space-y-12 sm:py-16 print:hidden">
        <section className={displayed ? "mx-auto w-full max-w-[52rem]" : "mx-auto w-full max-w-4xl"} aria-label={displayed ? "Lesson request" : "Plan a lesson"}>
          {(planningNotice || recoverableDraft) && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm" role="status">
              {planningNotice && <p className="max-w-2xl text-muted-foreground">{planningNotice}</p>}
              {recoverableDraft && (
                <Button type="button" variant="outline" size="sm" onClick={restoreUnfinishedDraft}>
                  Restore unfinished draft
                </Button>
              )}
            </div>
          )}
          <div className="mb-5 flex justify-end">
            {(lessons.length > 0 || savedPathways.length > 0 || account) && <Button type="button" variant="ghost" onClick={() => { setDeleteError(null); setDeletingAll(true); }}>Delete all saved plans</Button>}
            {lessons.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 shrink-0 rounded-full border-black/[0.08] bg-white px-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:bg-[var(--scaffold-hover)]"
                onClick={() => setIsRecentPlansOpen(true)}
                data-testid="button-open-recent-plans"
              >
                <BookMarked className="h-4 w-4 text-[var(--brand-teal-strong)]" aria-hidden="true" />
                <span className="hidden sm:inline">Recent plans</span>
                <span className="sm:hidden">Plans</span>
                <span className="rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {lessons.length}
                </span>
              </Button>
            )}
          </div>
          {displayed ? (
            <div className="lesson-request-bar" data-testid="request-summary">
              <div><strong>Your request</strong><p>{displayed.gradeLevel} · {displayed.topic || displayed.lesson.title}</p></div>
              <Button ref={requestButton} type="button" variant="outline" aria-label={isEditingRequest ? "Close your request" : "Edit your request"}
                aria-expanded={isEditingRequest} aria-controls="planner-request-form"
                onClick={() => setIsEditingRequest((current) => !current)}>
                {isEditingRequest ? <X size={16} aria-hidden="true" /> : <Pencil size={16} aria-hidden="true" />}
                {isEditingRequest ? "Close" : "Edit"}
              </Button>
            </div>
          ) : <>
          <p className="planner-kicker">{isGenerating ? "Step 2 of 3 · Prepare your support" : "Step 1 of 3 · Paste your lesson"}</p>
          <h1
            id="home-heading"
            className="planner-title"
          >
            Plan a <span>lesson</span>
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-[var(--scaffold-muted)] sm:text-lg">
            Turn rough notes into a ready-to-teach plan for multilingual
            learners.
          </p>
          {welcomeBackPlan ? (
            <WelcomeBack
              key={welcomeBackPlan.id}
              title={welcomeBackPlan.lesson.title}
              savedChoice={settingsForPlan(welcomeBackPlan).checkIn?.choice}
              carried={carriedLesson}
              onAnswer={(choice, observation) => answerWelcomeBack(welcomeBackPlan, choice, observation)}
              onChangeAnswer={changeWelcomeBackAnswer}
              onContinue={() => requestForm.current?.querySelector<HTMLInputElement>('[data-testid="input-topic"]')?.focus()}
              onOpenPlan={() => viewSavedLesson(welcomeBackPlan)}
              onDismiss={() => {
                setWelcomeBackDismissed(true);
                requestForm.current?.querySelector<HTMLInputElement>('[data-testid="input-topic"]')?.focus();
              }}
            />
          ) : <PlannerSteps />}
          </>}
        </section>

        {shareError && (
          <div
            className="flex items-start gap-3 rounded-2xl border border-destructive/25 bg-destructive/5 px-4 py-3.5 text-sm leading-relaxed text-destructive"
            role="alert"
          >
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <p>
              This shared-plan link was turned off, has expired, or is
              incomplete. Ask the sender for a new link.
            </p>
          </div>
        )}

        <div className="mx-auto w-full max-w-4xl" hidden={Boolean(displayed && !isEditingRequest)}>
          <Card className="planner-surface overflow-hidden">
            <CardContent className="p-6 sm:p-8 lg:p-10">
              <Form {...form}>
                <form
                  id="planner-request-form" ref={requestForm} aria-label="Your lesson request"
                  onKeyDown={(event) => {
                    if (displayed && event.key === "Escape" && !event.defaultPrevented && event.currentTarget.contains(event.target as Node)) {
                      event.preventDefault();
                      setIsEditingRequest(false);
                      requestButton.current?.focus();
                    }
                  }}
                  onSubmit={form.handleSubmit(onSubmit)}
                  className="space-y-6"
                >
                  {displayed && <p className="text-sm leading-relaxed text-muted-foreground">{isDemo
                    ? "Sample mode uses the prepared lesson. Use Edit plan to adapt its materials."
                    : "Edit this request, then choose Create support plan to make a new plan."}</p>}
                  <div className="space-y-6">
                    <div className="grid gap-4 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)_minmax(0,1.25fr)]">
                      <FormField
                        control={form.control}
                        name="topic"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="flex items-center gap-2 text-sm font-semibold">
                              <span className="planner-label-icon bg-[var(--scaffold-goal)] text-[var(--scaffold-goal-ink)]">
                                <BookOpenText className="h-3.5 w-3.5" aria-hidden="true" />
                              </span>
                              Lesson focus <span className="font-normal text-muted-foreground">(optional)</span>
                            </FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                data-testid="input-topic"
                                placeholder="e.g. Fractions, photosynthesis"
                                className="planner-control min-h-11 rounded-xl border-black/[0.10] bg-[var(--scaffold-white)] shadow-none"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="gradeLevel"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="flex items-center gap-2 text-sm font-semibold">
                              <span className="planner-label-icon bg-[var(--scaffold-language)] text-[var(--scaffold-language-ink)]">
                                <Target className="h-3.5 w-3.5" aria-hidden="true" />
                              </span>
                              Grade
                            </FormLabel>
                            <Select onValueChange={(value) => { if (value) field.onChange(value); }} value={field.value}>
                              <FormControl>
                                <SelectTrigger data-testid="select-grade-level" className="planner-control min-h-11 rounded-xl border-black/[0.10] bg-[var(--scaffold-white)] text-sm shadow-none">
                                  <SelectValue placeholder="Select a grade" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                {(Object.values(GenerateLessonPlanBodyGradeLevel) as string[]).map((grade) => (
                                  <SelectItem key={grade} value={grade} className="text-sm">{grade}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="languageSupportLevel"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="flex items-center gap-2 text-sm font-semibold">
                              <span className="planner-label-icon bg-[var(--scaffold-language)] text-[var(--scaffold-language-ink)]">
                                <Languages className="h-3.5 w-3.5" aria-hidden="true" />
                              </span>
                              Language support
                            </FormLabel>
                            <Select onValueChange={(value) => { if (value) field.onChange(value); }} value={field.value}>
                              <FormControl>
                                <SelectTrigger data-testid="select-language-support-level" className="planner-control min-h-11 rounded-xl border-black/[0.10] bg-[var(--scaffold-white)] text-sm shadow-none">
                                  <SelectValue placeholder="Choose support" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                {(Object.entries(GenerateLessonPlanBodyLanguageSupportLevel) as [string, string][]).map(([, value]) => (
                                  <SelectItem key={value} value={value} className="text-sm">
                                    {supportLevelLabels[value]}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <p className="text-xs leading-5 text-muted-foreground">Choose the amount of language support students need for this task.</p>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    <FormField
                      control={form.control}
                      name="sourceMaterial"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-sm font-semibold">Paste your lesson <span className="font-normal text-muted-foreground">(optional)</span></FormLabel>
                          <FormControl>
                            <Textarea
                              {...field}
                              value={field.value ?? ""}
                              data-testid="input-source-material"
                              maxLength={MAX_SOURCE_MATERIAL_CHARS}
                              placeholder="Paste the lesson goal, task directions, success criteria, or relevant planning notes."
                              className="planner-control min-h-32 resize-y rounded-xl border-black/[0.10] bg-white text-sm leading-6 shadow-none"
                            />
                          </FormControl>
                          <p className="text-xs leading-5 text-muted-foreground">Paste only relevant lesson text. Leave out student records and identifying work. Review personal-detail suggestions below before creating support.</p>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="notes"
                      render={({ field }) => (
                        <FormItem>
                          <div className="flex items-end justify-between gap-3">
                            <div>
                              <FormLabel className="flex items-center gap-2 text-base font-semibold text-foreground">
                                <span className="planner-label-icon h-7 w-7 bg-[var(--brand-sun)]/25 text-[var(--scaffold-warning-ink)]">
                                  <MessageSquareQuote className="h-4 w-4" aria-hidden="true" />
                                </span>
                                What have you noticed in this task?
                              </FormLabel>
                              <p id="classroom-need-guidance" className="mt-1 text-sm leading-5 text-muted-foreground">
                                Describe what students can do and where they get stuck. Optional when you paste a lesson; unknown observations stay unknown.
                              </p>
                            </div>
                            <span className={`shrink-0 text-xs tabular-nums ${notesLength > MAX_NOTES_CHARS * 0.9 ? "font-medium text-destructive" : "text-muted-foreground"}`}>
                              {notesLength}/{MAX_NOTES_CHARS}
                            </span>
                          </div>
                          <FormControl>
                            <Textarea
                              {...field}
                              data-testid="input-notes"
                              aria-required={sourceMaterialValue.trim().length < 5}
                              aria-describedby="classroom-need-guidance classroom-need-privacy"
                              maxLength={MAX_NOTES_CHARS}
                              placeholder="e.g. Students can find a detail but need help explaining the connection. Or describe the lesson task if you have no text to paste."
                              className="planner-control min-h-[190px] resize-y rounded-2xl border-black/[0.10] bg-[var(--scaffold-white)] text-base leading-relaxed shadow-none"
                              onChange={(event) => {
                                field.onChange(event);
                                if (!form.getValues("topic").trim()) {
                                  form.setValue("topic", topicFromBrief(event.target.value), {
                                    shouldDirty: true,
                                    shouldValidate: true,
                                  });
                                }
                              }}
                            />
                          </FormControl>
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <p id="classroom-need-privacy" className="text-xs leading-relaxed text-muted-foreground">
                              We look for names and personal details, but please check. Your submitted text goes to Scaffold’s API and OpenAI when you create support.
                            </p>
                            <FormMessage />
                          </div>
                        </FormItem>
                      )}
                    />

                    <fieldset className="space-y-3 rounded-xl border p-4" aria-describedby="learner-context-privacy">
                      <legend className="px-1 text-sm font-semibold">Learners in this task (optional)</legend>
                      <p id="learner-context-privacy" className="text-sm text-muted-foreground">Describe speaking, reading and writing separately. No student names or private information.</p>
                      <div className="grid gap-4 sm:grid-cols-3">
                        {([
                          ["speaking", "Speaking", "Can retell orally and answer a partner’s question."],
                          ["reading", "Reading", "Can find a detail but needs help reading unfamiliar words."],
                          ["writing", "Writing", "Can retell orally but stops after one sentence when writing."],
                        ] as const).map(([mode, label, example]) => <FormField key={mode} control={form.control} name={`learnerContext.${mode}`} render={({ field }) => <FormItem>
                          <FormLabel>{label}</FormLabel><FormControl><Textarea {...field} value={field.value ?? ""} aria-describedby="learner-context-privacy" data-testid={`input-learner-${mode}`} maxLength={300} placeholder={example} className="min-h-28" /></FormControl><FormMessage />
                        </FormItem>} />)}
                      </div>
                    </fieldset>

                    <PersonalDetailsReview fields={[
                      { id: "notes", label: "Classroom notes", value: notesValue, personPhrasing: true },
                      { id: "sourceMaterial", label: "Pasted lesson", value: sourceMaterialValue },
                      ...(["speaking", "reading", "writing"] as const).map(mode => ({ id: `learnerContext.${mode}`, label: mode[0].toUpperCase() + mode.slice(1), value: learnerContextValue?.[mode] ?? "", personPhrasing: true })),
                    ]} onChange={(id, value) => {
                      if (id === "notes" && form.getValues("topic") === topicFromBrief(notesValue)) form.setValue("topic", topicFromBrief(value));
                      form.setValue(id as "notes" | "sourceMaterial" | `learnerContext.${"speaking" | "reading" | "writing"}`, value, { shouldDirty: true, shouldValidate: true });
                    }} />

                    <details className="planner-options group rounded-xl border">
                      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                        <span className="flex items-center gap-2">
                          <span className="planner-label-icon bg-[var(--brand-blue)]/12 text-[var(--brand-blue-strong)]">
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                          More options
                        </span>
                        <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                      </summary>
                      <div className="space-y-5 border-t border-black/[0.07] p-5">
                        <fieldset>
                          <legend className="text-sm font-semibold text-foreground">Output languages</legend>
                          <div className="mt-3 grid gap-4 sm:grid-cols-2">
                            <label className="space-y-2 text-sm font-medium">
                              <span className="block">Teacher guidance</span>
                              <select value={languagePreferences.teacher} onChange={(event) => {
                                const language = event.target.value;
                                if (isLanguage(language)) setLanguagePreferences((current) => ({ ...current, teacher: language }));
                              }} className="planner-control min-h-11 w-full rounded-xl border border-black/[0.10] bg-white px-3 text-sm shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                                {supportedLanguages.map((language) => <option key={language.code} value={language.code}>{language.name}</option>)}
                              </select>
                            </label>
                            <label className="space-y-2 text-sm font-medium">
                              <span className="block">Student materials</span>
                              <select value={languagePreferences.studentMaterials} onChange={(event) => {
                                const language = event.target.value;
                                if (isLanguage(language)) setLanguagePreferences((current) => ({ ...current, studentMaterials: language }));
                              }} className="planner-control min-h-11 w-full rounded-xl border border-black/[0.10] bg-white px-3 text-sm shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                                {supportedLanguages.map((language) => <option key={language.code} value={language.code}>{language.name}</option>)}
                              </select>
                            </label>
                          </div>
                        </fieldset>
                      </div>
                    </details>

                    {errorMsg && (
                      <div className="flex items-start gap-2 rounded-xl border border-destructive/20 bg-destructive/[0.06] px-3.5 py-3 text-sm text-destructive" role="alert">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{errorMsg}</span>
                      </div>
                    )}
                    {cooldownSecs > 0 && !errorMsg && (
                      <div className="rounded-xl border border-[var(--brand-blue)]/30 bg-[var(--brand-blue)]/10 px-3.5 py-3 text-sm text-[var(--brand-blue-strong)]" role="status">
                        You can create another plan in {cooldownSecs} seconds. Your notes will stay in place.
                      </div>
                    )}
                    <div className="flex flex-col gap-3 border-t border-black/[0.08] pt-6 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {isDemo ? "Sample mode shows a prepared example without using AI." : "You’ll get a reviewable starting point to adapt for your classroom."}
                      </p>
                      <Button type="submit" disabled={!canSubmit} data-testid="button-generate" className="planner-primary min-h-12 w-full shrink-0 rounded-full px-5 text-sm font-semibold sm:w-auto">
                        {isGenerating ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Building your plan...</> : cooldownSecs > 0 ? `Wait ${cooldownSecs}s` : "Create my support plan"}
                      </Button>
                    </div>
                  </div>

                </form>
              </Form>
            </CardContent>
          </Card>

          <aside
            className="hidden"
            aria-label="Your Scaffold workspace"
          >
            {lessons.length > 0 ? (
              <Card className="border-white/90 bg-card/90 shadow-[0_18px_50px_rgba(15,45,74,0.06)]">
                <CardHeader className="px-5 pb-2 pt-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <CardTitle className="flex items-center gap-2 text-base font-semibold">
                        <BookMarked
                          className="h-4 w-4 text-[var(--brand-teal-strong)]"
                          aria-hidden="true"
                        />
                        Continue your work
                      </CardTitle>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        Saved in this browser. Signed-in account plans and their check-ins/timings also sync across devices.
                      </p>
                    </div>
                    <span className="rounded-full bg-muted px-2 py-1 text-[11px] font-medium text-muted-foreground">
                      {lessons.length} {lessons.length === 1 ? "plan" : "plans"}
                    </span>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2 px-4 pb-4">
                  {lessons.slice(0, 3).map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      className="group flex min-h-16 w-full items-center gap-3 rounded-xl border border-border/70 bg-background/60 px-3.5 py-3 text-left transition-colors hover:border-[var(--brand-blue)]/35 hover:bg-[var(--brand-blue)]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => viewSavedLesson(entry)}
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-blue)]/10 text-[var(--brand-blue-strong)]">
                        <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-foreground">
                          {entry.lesson.title}
                        </span>
                        <span className="mt-1 block truncate text-xs text-muted-foreground">
                          {entry.gradeLevel}
                          {entry.languageSupportLevel && ` · ${supportLevelLabels[entry.languageSupportLevel] || "Language support"}`}
                          {" · "}{formatDate(entry.savedAt)}
                        </span>
                      </span>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                  <p className="px-1 pt-2 text-xs leading-relaxed text-muted-foreground">
                    Open a plan to edit, duplicate, share, or print it.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <Card className="border-white/90 bg-card/75 shadow-[0_18px_50px_rgba(15,45,74,0.04)]">
                <CardHeader className="px-5 pb-2 pt-5">
                  <CardTitle className="text-base font-semibold">
                    A useful place to start
                  </CardTitle>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    Describe the lesson or classroom moment in your own words.
                    You can refine the details later.
                  </p>
                </CardHeader>
                <CardContent className="px-5 pb-5">
                  <div className="space-y-3 text-sm text-muted-foreground">
                    {[
                      "Your instructional goal",
                      "The language barrier you’re noticing",
                      "What students should be able to do next",
                    ].map((item) => (
                      <div key={item} className="flex items-start gap-2.5">
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-teal-strong)]"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            <p className="px-1 text-xs leading-relaxed text-muted-foreground">
              Teacher review stays central. Scaffold suggests options you can
              adapt to your students, curriculum, and professional judgment.
            </p>
          </aside>
        </div>

        {!displayed && !isGenerating && (
          <section
            className="flex flex-col items-center justify-center gap-1 px-4 text-center text-sm text-muted-foreground sm:flex-row sm:gap-2"
            aria-labelledby="lesson-preview-heading"
          >
            <h2
              id="lesson-preview-heading"
              className="font-medium text-foreground"
            >
              Your plan will appear here.
            </h2>
            <p>Start with the lesson information above.</p>
          </section>
        )}

        {isGenerating && !displayed && <GenerationProgress mode="lesson" />}

        <Sheet open={isRecentPlansOpen} onOpenChange={setIsRecentPlansOpen}>
          <SheetContent
            side="right"
            className="flex w-full flex-col p-0 sm:max-w-md"
          >
            <SheetHeader className="border-b border-border/70 px-5 pb-4 pt-6 text-left sm:px-6">
              <div className="flex items-center gap-2 pr-8">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-teal)]/15 text-[var(--brand-teal-strong)]">
                  <BookMarked className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <SheetTitle>Continue your work</SheetTitle>
                  <SheetDescription className="mt-1 leading-relaxed">
                    Saved in this browser. Signed-in account plans and their check-ins/timings also sync across devices.
                  </SheetDescription>
                </div>
              </div>
            </SheetHeader>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-4 sm:px-5">
              {lessons.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className="group flex min-h-16 w-full items-center gap-3 rounded-xl border border-border/70 bg-background/60 px-3.5 py-3 text-left transition-colors hover:border-[var(--brand-blue)]/35 hover:bg-[var(--brand-blue)]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => {
                    setIsRecentPlansOpen(false);
                    viewSavedLesson(entry);
                  }}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-blue)]/10 text-[var(--brand-blue-strong)]">
                    <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-foreground">
                      {entry.lesson.title}
                    </span>
                    <span className="mt-1 block truncate text-xs text-muted-foreground">
                      {entry.gradeLevel}
                      {entry.languageSupportLevel && ` · ${supportLevelLabels[entry.languageSupportLevel] || "Language support"}`}
                      {" · "}{formatDate(entry.savedAt)}
                    </span>
                  </span>
                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </button>
              ))}
              <p className="px-1 pb-2 pt-3 text-xs leading-relaxed text-muted-foreground">
                Open a plan to edit, duplicate, share, or print it.
              </p>
            </div>
          </SheetContent>
        </Sheet>

        {displayed && (
          <section
            data-testid="section-results"
            className="lesson-results"
          >
            <LessonPlanResults
              displayed={displayed}
              onUpdateTiming={updateLessonTiming}
              diagnosis={displayedDiagnosis!}
              isDemo={isDemo}
              isSharedPlan={isSharedPlan}
              savedId={savedId}
              isEditing={isEditing}
              copiedSection={copiedSection}
              onCopy={copySection}
              onCopyPlan={() => copySection("full-plan", formatLessonForCopy(displayed))}
              onUpdateLesson={updateLesson}
              onToggleEditing={toggleEditing}
              onShare={shareCurrentPlan}
              onPrint={(trigger) => { printTrigger.current = trigger; setShowPrintOptions(true); }}
              onPrintStudent={() => setPrintRequest({ target: "student" })}
              onNewPlan={startNewPlan}
              onSaveSharedCopy={saveSharedCopy}
              checkIn={<>
            {settingsStatus?.id === savedId && <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground" role="status">
              <p>{settingsStatus.state === "saving" ? "Saved in this browser. Saving settings to your account…" : settingsStatus.state === "saved" ? "Settings saved to your account for your other devices." : settingsStatus.state === "error" ? "Saved in this browser. Your account could not be reached." : "Saved in this browser. Sign in to sync these settings across devices."}</p>
              {settingsStatus.state === "error" && <Button type="button" variant="outline" onClick={retrySettingsSync}>Try saving settings again</Button>}
            </div>}
            {savedId && !isSharedPlan && !isDemo && <LessonCheckIn
              key={savedId} lesson={displayed.lesson}
              checkIn={settingsForPlan(displayed).checkIn ?? undefined}
              onSave={(checkIn: PlanCheckIn) => updatePlanSettings({ checkIn })}
              onPrint={(nextLessonChoice) => setPrintRequest({ target: "student", nextLessonChoice })}
            />}

              </>}
              rationale={
                <SupportNotes
                  lesson={displayed.lesson}
                  diagnosis={displayedDiagnosis!}
                  isEditing={isEditingDiagnosis}
                  onToggleEditing={() => setIsEditingDiagnosis((current) => !current)}
                  onChange={updatePlanningDiagnosis}
                />
              }

            />

            {displayed.lesson.sourcesUsed?.length > 0 && (
              <div className="flex items-center gap-2 px-1 text-xs leading-relaxed text-muted-foreground">
                <LibraryBig
                  className="h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  {`Teaching support: ${supportLevelLabels[displayed.languageSupportLevel] || "Language support"}${
                    displayed.unitProfile ? ` and ${displayed.unitProfile}` : ""
                  }.`}
                </span>
              </div>
            )}
            <p className="px-1 text-xs leading-relaxed text-muted-foreground">
              This is general teaching support. Check it against your curriculum and students' responses.
            </p>
            <p className="rounded-xl border border-[var(--brand-sun)]/30 bg-[var(--brand-sun)]/10 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
              Teacher review required: Scaffold generates instructional
              suggestions, not official proficiency determinations or
              individualized educational recommendations. Adapt this plan to
              your students, curriculum, school policies, and professional
              judgment.
            </p>
            {feedbackPlanId &&
              savedId === feedbackPlanId &&
              !isDemo &&
              !isSharedPlan &&
              !isGenerating && <FeedbackInvitation key={feedbackPlanId} />}
            {!isSharedPlan && (
              <details className="group overflow-hidden rounded-2xl border border-[var(--brand-purple)]/25 bg-[var(--brand-purple)]/[0.045] shadow-none">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-2">
                    <span className="planner-label-icon bg-[var(--brand-purple)]/15 text-[var(--brand-purple-strong)]">
                      <UserRoundPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    Save this plan across devices
                  </span>
                  <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="space-y-3 border-t border-[var(--brand-purple)]/15 px-5 py-5 sm:px-6">
                  {captureNotice ? (
                    <div className="flex items-start gap-2.5 rounded-xl border border-[var(--brand-teal)]/30 bg-[var(--brand-teal)]/10 px-3.5 py-3 text-sm leading-relaxed text-[var(--brand-teal-strong)]" role="status">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{captureNotice}</span>
                    </div>
                  ) : (
                    <>
                      <p className="text-sm leading-relaxed text-muted-foreground">Sign in only if you want to open this plan on another device.</p>
                      <GoogleSignInButton onCredential={handleAccountCredential} />
                      <button type="button" onClick={continueWithoutSaving} className="min-h-10 text-left text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        Continue without syncing
                      </button>
                      {(captureError || accountError) && <p className="text-xs leading-relaxed text-destructive" role="alert">{captureError || accountError}</p>}
                    </>
                  )}
                </div>
              </details>
            )}
          </section>
        )}

        {lessons.length > 0 && displayed && (
          <section className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <BookMarked className="h-4 w-4 text-muted-foreground" />
                  Saved plans
                  <span className="text-xs font-medium text-muted-foreground">
                    ({lessons.length})
                  </span>
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Stored in this browser; signed-in account copies also sync
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {lessons.map((entry) => {
                const isActive = savedId === entry.id;
                return (
                  <div
                    key={entry.id}
                    className={`group flex min-w-0 items-center gap-1 rounded-xl border pr-2 transition-colors ${
                      isActive
                        ? "border-primary/30 bg-primary/5"
                        : "border-border bg-card hover:bg-muted/40"
                    }`}
                  >
                    <button
                      type="button"
                      className="lesson-library-open flex min-w-0 flex-1 items-center gap-3 rounded-xl px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                      onClick={() => viewSavedLesson(entry)}
                    >
                      <span className="sr-only">Open </span>
                      <div className="min-w-0 flex-1">
                        <div className="lesson-library-title flex items-center gap-2">
                          <p className="min-w-0 break-words text-sm font-semibold text-foreground">
                            {entry.lesson.title}
                          </p>
                          {isActive && (
                            <Badge
                              variant="outline"
                              className="shrink-0 border-[var(--brand-teal)]/40 bg-[var(--brand-teal)]/10 text-[10px] text-[var(--brand-teal-strong)]"
                            >
                              Current
                            </Badge>
                          )}
                        </div>
                        {entry.topic && entry.topic !== entry.lesson.title && (
                          <p className="mt-0.5 truncate text-xs text-muted-foreground">
                            Topic: {entry.topic}
                          </p>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span>{entry.gradeLevel}</span>
                          {entry.languageSupportLevel && <>
                            <span aria-hidden="true">·</span>
                            <span>{supportLevelLabels[entry.languageSupportLevel] || "Language support"}</span>
                          </>}
                          <span aria-hidden="true">·</span>
                          <time dateTime={entry.savedAt}>
                            {formatDate(entry.savedAt)}
                          </time>
                        </div>
                      </div>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-all hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          aria-label={`More options for ${entry.lesson.title}`}
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        className="w-44 rounded-xl p-1.5"
                      >
                        <DropdownMenuItem
                          className="min-h-10 rounded-lg"
                          onSelect={() => beginRename(entry)}
                        >
                          <Pencil className="h-4 w-4" />
                          Rename
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="min-h-10 rounded-lg"
                          onSelect={() => duplicateSavedLesson(entry)}
                        >
                          <Files className="h-4 w-4" />
                          Duplicate
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="min-h-10 rounded-lg text-destructive focus:bg-destructive/10 focus:text-destructive"
                          onSelect={() => { setDeleteError(null); setDeletingLesson(entry); }}
                        >
                          <Trash2 className="h-4 w-4" />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <Dialog
          open={Boolean(shareUrl || shareWarning || shareNotice)}
          onOpenChange={(open) => {
            if (!open) closeShareDialog();
          }}
        >
          <DialogContent className="w-[calc(100%-2rem)] rounded-2xl border-border/80 bg-card sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Share2
                  className="h-5 w-5 text-[var(--brand-teal-strong)]"
                  aria-hidden="true"
                />
                Share this plan
              </DialogTitle>
              <DialogDescription className="leading-relaxed">
                {shareWarning
                  ? "You can share this plan by copying it or printing it."
                  : "Your coworker opens this link in Scaffold and can save their own copy. You can turn the link off at any time."}
              </DialogDescription>
            </DialogHeader>
            {shareWarning && <p role="alert">{shareWarning}</p>}
            {shareNotice && <p role="status" className="text-sm leading-relaxed">{shareNotice}</p>}
            {shareUrl && currentShare && <div className="space-y-2">
              <Input
                value={shareUrl}
                readOnly
                aria-label="Share link"
                className="h-12 bg-muted/40 text-xs"
                onFocus={(event) => event.currentTarget.select()}
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                Anyone with this link can view the plan until{" "}
                {formatShareExpiry(currentShare.expiresAt)}, when it stops
                working. Don’t include student names or private details.
              </p>
            </div>}
            {otherShares.length > 0 && <details className="text-sm">
              <summary className="cursor-pointer rounded-md font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
                Your other working links ({otherShares.length})
              </summary>
              <ul className="mt-2 space-y-2">
                {otherShares.map((share) => (
                  <li key={share.id} className="flex items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block truncate">{share.title}</span>
                      <span className="block text-xs text-muted-foreground">
                        Works until {formatShareExpiry(share.expiresAt)}
                      </span>
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={turningOffShare === share.id}
                      onClick={() => turnOffShare(share)}
                      aria-label={`Turn off the link for ${share.title}`}
                    >
                      Turn off
                    </Button>
                  </li>
                ))}
              </ul>
            </details>}
            <DialogFooter className="gap-2 sm:space-x-0">
              <Button
                type="button"
                variant="ghost"
                onClick={closeShareDialog}
              >
                {shareUrl ? "Cancel" : "Close"}
              </Button>
              {shareUrl && currentShare && <Button
                type="button"
                variant="outline"
                disabled={turningOffShare === currentShare.id}
                onClick={() => turnOffShare(currentShare)}
              >
                Turn off link
              </Button>}
              {shareUrl && <Button
                type="button"
                className="gap-2"
                onClick={() => copySection("share-link", shareUrl ?? "")}
              >
                {copiedSection === "share-link" ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {copiedSection === "share-link" ? "Link copied" : "Copy link"}
              </Button>}
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog
          open={Boolean(renamingLesson)}
          onOpenChange={(open) => {
            if (!open) {
              setRenamingLesson(null);
              setRenameValue("");
            }
          }}
        >
          <DialogContent className="w-[calc(100%-2rem)] rounded-2xl border-border/80 bg-card sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Rename plan</DialogTitle>
              <DialogDescription>
                Choose a name that will be easy to find later.
              </DialogDescription>
            </DialogHeader>
            <Input
              value={renameValue}
              onChange={(event) => setRenameValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") confirmRename();
              }}
              aria-label="Plan name"
              className="h-12"
              autoFocus
            />
            <DialogFooter className="gap-2 sm:space-x-0">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setRenamingLesson(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={confirmRename}
                disabled={!renameValue.trim()}
              >
                Save name
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <AlertDialog
          open={Boolean(deletingLesson) || deletingAll}
          onOpenChange={(open) => {
            if (!open && !isDeleting) { setDeletingLesson(null); setDeletingAll(false); setDeleteError(null); }
          }}
        >
          <AlertDialogContent className="w-[calc(100%-2rem)] rounded-2xl border-border/80 bg-card sm:max-w-md">
            <AlertDialogHeader>
              <AlertDialogTitle>{deletingAll ? "Delete all saved plans?" : "Delete this lesson?"}</AlertDialogTitle>
              <AlertDialogDescription>
                {deletingAll ? `All ${lessons.length} lesson plans and ${savedPathways.length} pathways in this browser${account ? " and all plans saved to your signed-in account" : ""}` : `“${deletingLesson?.lesson.title}”`}
                {deletingAll ? " will be deleted" : ` will be removed from this browser${account ? " and your signed-in account" : ""}`}, including check-ins and lesson timings. This can’t be undone. Shared links and copies already kept elsewhere will still work.
              </AlertDialogDescription>
              {deletingAll && <ul aria-label="Plans to delete" className="max-h-40 overflow-y-auto text-sm">{lessons.map(item => <li key={item.id}>{item.title}</li>)}{savedPathways.map(item => <li key={`pathway:${item.id}`}>{item.title} · Pathway</li>)}</ul>}
              {deleteError && <p role="alert" className="text-sm text-destructive">{deleteError}</p>}
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isDeleting}>{deletingAll ? "Keep plans" : "Keep lesson"}</AlertDialogCancel>
              <AlertDialogAction
                className="border-destructive bg-destructive text-destructive-foreground hover:bg-destructive/90"
                disabled={isDeleting}
                onClick={(event) => { event.preventDefault(); void confirmDelete(); }}
              >
                {isDeleting ? "Deleting…" : deletingAll ? "Delete all plans" : "Delete lesson"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </main>
    </div>
  );
}
