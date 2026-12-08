import { useState } from "react";
import { Check } from "lucide-react";
import { Button } from "./ui/button";
import { findPersonalDetails, removePersonalDetail } from "@/lib/personal-details";

export interface ReviewField { id: string; label: string; value: string; personPhrasing?: boolean }

export function PersonalDetailsReview({ fields, onChange }: {
  fields: ReviewField[];
  onChange: (id: string, value: string) => void;
}) {
  const [kept, setKept] = useState<Set<string>>(() => new Set());
  const findings = fields.flatMap(field => findPersonalDetails(field.value, { personPhrasing: field.personPhrasing }).map(detail => ({
    field, detail, key: JSON.stringify([field.id, field.value, detail.start]),
  })));
  if (!findings.length) return null;
  return <section aria-labelledby="personal-details-heading" className="space-y-3 rounded-xl border border-border bg-muted/40 p-4" data-testid="personal-details-review">
    <h2 id="personal-details-heading" className="text-base font-semibold">Check possible personal details</h2>
    <p className="text-sm text-muted-foreground">We look for names and personal details, but please check.</p>
    <p className="text-sm text-muted-foreground">This check runs only in your browser. Remove or keep each suggestion. You can still create support.</p>
    <ul className="space-y-3">
      {findings.map(({ field, detail, key }) => <li key={key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background p-3">
        <p className="min-w-0 break-words text-sm"><strong>{detail.text}</strong> · {detail.kind} · {field.label}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" aria-label={`Remove ${detail.text} from ${field.label}`} onClick={() => onChange(field.id, removePersonalDetail(field.value, detail))}>Remove</Button>
          <Button type="button" variant="ghost" size="sm" aria-label={`Keep ${detail.text} in ${field.label}`} aria-pressed={kept.has(key)} onClick={() => setKept(current => new Set([...current, key]))}>Keep{kept.has(key) && <Check aria-hidden="true" size={16} />}</Button>
        </div>
      </li>)}
    </ul>
  </section>;
}
