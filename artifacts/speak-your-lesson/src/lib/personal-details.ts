/** Local suggestions only. Never used as a guarantee or a generation gate. */
export interface PersonalDetail {
  text: string;
  kind: "possible name" | "email" | "phone number" | "identifier";
  start: number;
  end: number;
}

const nonNames = new Set(["The", "This", "That", "They", "Their", "Students", "Student", "Learners", "Grade", "Reading", "Writing", "Speaking", "English", "Read", "Explain", "Use", "Can", "Needs", "ID", "Id", "Number"]);

export function findPersonalDetails(text: string): PersonalDetail[] {
  const found: PersonalDetail[] = [];
  const add = (value: string, start: number, kind: PersonalDetail["kind"]) => {
    if (!found.some(item => start < item.end && start + value.length > item.start))
      found.push({ text: value, start, end: start + value.length, kind });
  };
  for (const match of text.matchAll(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi))
    add(match[0], match.index!, "email");
  for (const match of text.matchAll(/\b(?:student\s*(?:id|number|no\.?)|pupil\s*id|learner\s*id|id\s*(?:number|no\.?)?)\s*[:#=-]?\s*([A-Z0-9][A-Z0-9-]{3,24})\b/gi)) {
    if (/\d/.test(match[1])) add(match[1], match.index! + match[0].lastIndexOf(match[1]), "identifier");
  }
  for (const match of text.matchAll(/(?<![\p{L}\d])(?:\+?\d[\d ().-]{6,}\d)(?![\p{L}\d])/gu)) {
    const digits = match[0].replace(/\D/g, "");
    if (digits.length >= 7 && digits.length <= 15 && !/^\d{4}-\d{2}-\d{2}$/.test(match[0]))
      add(match[0], match.index!, "phone number");
  }
  const name = String.raw`([\p{Lu}][\p{L}\p{M}'’-]{1,30}(?:[ -][\p{Lu}][\p{L}\p{M}'’-]{1,30}){0,2})`;
  const patterns = [
    new RegExp(String.raw`\b(?:[Ss]tudents?|[Pp]upils?|[Ll]earners?|[Cc]hild)(?:\s+(?:named|called))?\s*[:,]?\s+${name}`, "gu"),
    new RegExp(String.raw`${name}\s*,?\s+(?:is\s+)?(?:a|the|my|our)\s+(?:student|pupil|learner|child)\b`, "gu"),
  ];
  for (const pattern of patterns) for (const match of text.matchAll(pattern)) {
    const value = match[1];
    // Context is deliberately narrow: capitalized book characters, authors and
    // titles alone do not imply a student's identity.
    if (value.split(/[ -]/).some(part => nonNames.has(part))) continue;
    add(value, match.index! + match[0].indexOf(value), "possible name");
  }
  return found.sort((a, b) => a.start - b.start);
}

export function removePersonalDetail(text: string, detail: PersonalDetail): string {
  return text.slice(0, detail.start) + text.slice(detail.end);
}
