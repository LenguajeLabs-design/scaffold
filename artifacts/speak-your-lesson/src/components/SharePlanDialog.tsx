import { useEffect, useRef, useState } from "react";
import { Check, Copy, Eye, Lock, Mail, Share2, Users } from "lucide-react";
import {
  FaFacebookF,
  FaLinkedinIn,
  FaWhatsapp,
  FaXTwitter,
} from "react-icons/fa6";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { trackFunnelEvent } from "@/lib/analytics";
import {
  createShareLink,
  formatShareExpiry,
  listShareLinks,
  shareLinkUrl,
  socialShareLinks,
  turnOffShareLink,
  type ShareLink,
} from "@/lib/shared-links";
import {
  hasClassNotes,
  withoutClassNotes,
  type SharedPlanSnapshot,
} from "@/lib/shared-plan";
import "./share-plan.css";

const SITE_ICONS = {
  Facebook: FaFacebookF,
  LinkedIn: FaLinkedinIn,
  WhatsApp: FaWhatsapp,
  X: FaXTwitter,
  Email: Mail,
};

const SHARE_TEXT =
  "A lesson support plan for multilingual learners, made with Scaffold";

/** Phones and tablets have a share menu that reaches the teacher's own apps. */
function hasPhoneShareMenu() {
  return (
    typeof navigator.share === "function" &&
    window.matchMedia("(pointer: coarse)").matches
  );
}

export function SharePlanDialog({
  plan,
  onClose,
}: {
  plan: SharedPlanSnapshot;
  /** `used` is true once the link was copied, sent or posted. */
  onClose: (used: boolean) => void;
}) {
  const [topic, setTopic] = useState(plan.topic.trim() || "Lesson support");
  const [topicConfirmed, setTopicConfirmed] = useState(false);
  const [includeNotes, setIncludeNotes] = useState(false);
  const [share, setShare] = useState<ShareLink | null>(null);
  const [otherShares, setOtherShares] = useState<ShareLink[]>([]);
  const [warning, setWarning] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [turningOff, setTurningOff] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // Only the newest request may update the window.
  const request = useRef(0);
  // A link that may already be in someone's hands must keep working.
  const linkUsed = useRef(false);
  const [phoneMenu] = useState(hasPhoneShareMenu);
  const url = share ? shareLinkUrl(share.id) : "";

  async function makeLink(withNotes: boolean) {
    const id = ++request.current;
    const replaced = share && !linkUsed.current ? share : null;
    linkUsed.current = false;
    setShare(null);
    setCopied(false);
    setWarning(null);
    setNotice(null);
    try {
      if (replaced) await turnOffShareLink(replaced.id).catch(() => undefined);
      const created = await createShareLink(
        withNotes ? { ...plan, topic: topic.trim() || "Lesson support" } : withoutClassNotes({ ...plan, topic: topic.trim() || "Lesson support" }),
      );
      if (id !== request.current) {
        void turnOffShareLink(created.id).catch(() => undefined);
        return;
      }
      setShare(created);
      const shares = await listShareLinks().catch(() => []);
      if (id === request.current)
        setOtherShares(shares.filter((item) => item.id !== created.id));
    } catch (error) {
      if (id === request.current)
        setWarning(
          error instanceof Error
            ? error.message
            : "We couldn’t create a share link. Copy the plan or print it to share it instead.",
        );
    }
  }

  // Closing while a request is pending must not leave an unseen link active.
  useEffect(() => () => { request.current++; }, []);

  async function turnOff(target: ShareLink) {
    setTurningOff(target.id);
    setNotice(null);
    try {
      await turnOffShareLink(target.id);
      if (share?.id === target.id) {
        setShare(null);
        setNotice(
          "Link turned off. Anyone who opens it now sees that it no longer works.",
        );
      } else {
        setOtherShares((shares) =>
          shares.filter((item) => item.id !== target.id),
        );
        setNotice(`Turned off the link for “${target.title}”.`);
      }
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "We couldn’t turn off that link. Try again.",
      );
    } finally {
      setTurningOff(null);
    }
  }

  async function copyLink() {
    linkUsed.current = true;
    try {
      await navigator.clipboard.writeText(url);
      trackFunnelEvent("support_copied", "planner");
      setCopied(true);
    } catch {
      setNotice(
        "We couldn’t copy the link. Select it above and copy it yourself.",
      );
    }
  }

  async function openPhoneMenu() {
    linkUsed.current = true;
    try {
      await navigator.share({ title: "Scaffold", text: SHARE_TEXT, url });
    } catch (error) {
      // Closing the menu without choosing an app is not a problem to report.
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setNotice(
          "Your phone’s share menu didn’t open. Copy the link instead.",
        );
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose(linkUsed.current);
      }}
    >
      <DialogContent className="share-dialog max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border-border/80 bg-card sm:max-w-lg">
        <DialogHeader className="share-dialog__header">
          <DialogTitle className="flex items-center gap-3">
            <span className="share-dialog__mark" aria-hidden="true">
              <span className="scaffold-mark w-6">
                <span />
                <span />
                <span />
              </span>
            </span>
            Share this plan
          </DialogTitle>
          <DialogDescription className="leading-relaxed">
            {warning
              ? "You can share this plan by copying it or printing it."
              : "Send it to a colleague or post it. Anyone who opens it can save their own copy. You can turn the link off at any time."}
          </DialogDescription>
        </DialogHeader>
        {warning && <p role="alert">{warning}</p>}
        {notice && (
          <p role="status" className="text-sm leading-relaxed">
            {notice}
          </p>
        )}
        {!topicConfirmed && <div className="space-y-2">
          <label htmlFor="share-topic" className="text-sm font-medium">Topic to share</label>
          <Input id="share-topic" value={topic} onChange={event => setTopic(event.target.value)} />
          <p className="text-sm text-muted-foreground">Confirm or replace this topic before sharing. Older plans may have filled it from class notes. Leave out private details.</p>
          <p className="text-sm">Topic in the shared plan: {topic.trim() || "Lesson support"}</p>
          <Button type="button" onClick={() => {
            setTopicConfirmed(true);
            void makeLink(includeNotes);
          }}>Confirm topic and create link</Button>
        </div>}
        {topicConfirmed && !share && !warning && !notice && (
          <p role="status" className="text-sm text-muted-foreground">
            Making your link…
          </p>
        )}
        {share && (
          <>
            <p className="text-sm">Topic: {topic.trim() || "Lesson support"}</p>
            <div className="space-y-2">
              <Input
                value={url}
                readOnly
                aria-label="Share link"
                className="h-12 bg-muted/40 text-xs"
                onFocus={(event) => event.currentTarget.select()}
                onCopy={() => {
                  linkUsed.current = true;
                }}
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                Anyone with this link can view the plan until{" "}
                {formatShareExpiry(share.expiresAt)}, when it stops working.
              </p>
            </div>
            {hasClassNotes(plan) && (
              <div
                className={`share-dialog__note share-dialog__note--${includeNotes ? "check" : "private"}`}
              >
                {includeNotes ? (
                  <Users size={20} aria-hidden="true" />
                ) : (
                  <Lock size={20} aria-hidden="true" />
                )}
                <Checkbox
                  id="share-class-notes"
                  className="order-last ml-auto mt-0.5 h-6 w-6 rounded-[6px] bg-white"
                  checked={includeNotes}
                  aria-describedby="share-class-notes-help"
                  onCheckedChange={(checked) => {
                    setIncludeNotes(checked === true);
                    void makeLink(checked === true);
                  }}
                />
                <div className="text-sm leading-relaxed">
                  <label htmlFor="share-class-notes" className="font-medium">
                    Include my class notes
                  </label>
                  <p
                    id="share-class-notes-help"
                    className="text-xs leading-relaxed"
                  >
                    {includeNotes
                      ? "This link shows your classroom observations, teacher notes and check-in. Send it only to colleagues who should see them."
                      : "Your classroom observations, teacher notes and check-in are left out."}
                  </p>
                </div>
              </div>
            )}
            <div className="share-dialog__note share-dialog__note--check">
              <Eye size={20} aria-hidden="true" />
              <p className="text-xs leading-relaxed">
                Read the plan through before you share it. Other parts can still
                reflect what you wrote about your class, so check for student
                names and private details.
              </p>
            </div>
            {!phoneMenu && !includeNotes && (
              <div>
                <h3 id="share-social-heading" className="text-sm font-medium">
                  Post or send it
                </h3>
                <ul
                  aria-labelledby="share-social-heading"
                  className="share-dialog__social mt-2"
                >
                  {socialShareLinks(url, SHARE_TEXT).map(({ name, href }) => {
                    const Icon = SITE_ICONS[name];
                    return (
                      <li key={name}>
                        <a
                          data-site={name}
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            linkUsed.current = true;
                          }}
                        >
                          <Icon size={18} aria-hidden="true" />
                          {name}
                          <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </>
        )}
        {otherShares.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer rounded-md font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
              Your other working links ({otherShares.length})
            </summary>
            <ul className="mt-2 space-y-2">
              {otherShares.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3"
                >
                  <span className="min-w-0">
                    <span className="block truncate">{item.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      Works until {formatShareExpiry(item.expiresAt)}
                    </span>
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={turningOff === item.id}
                    onClick={() => turnOff(item)}
                    aria-label={`Turn off the link for ${item.title}`}
                  >
                    Turn off
                  </Button>
                </li>
              ))}
            </ul>
          </details>
        )}
        <DialogFooter className="gap-2 sm:space-x-0">
          <Button type="button" variant="ghost" onClick={() => onClose(linkUsed.current)}>
            {share ? "Cancel" : "Close"}
          </Button>
          {share && (
            <Button
              type="button"
              variant="outline"
              disabled={turningOff === share.id}
              onClick={() => turnOff(share)}
            >
              Turn off link
            </Button>
          )}
          {share && (
            <Button
              type="button"
              variant={phoneMenu ? "outline" : "default"}
              className={`gap-2 ${phoneMenu ? "" : "share-dialog__main-action"}`}
              onClick={copyLink}
            >
              {copied ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              {copied ? "Link copied" : "Copy link"}
            </Button>
          )}
          {share && phoneMenu && (
            <Button type="button" className="share-dialog__main-action gap-2" onClick={openPhoneMenu}>
              <Share2 className="h-4 w-4" aria-hidden="true" /> Send or post
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
