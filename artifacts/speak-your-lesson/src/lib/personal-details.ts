/** Local suggestions only. Never used as a guarantee or a generation gate. */
export interface PersonalDetail {
  text: string;
  kind: "possible name" | "email" | "phone number" | "identifier";
  start: number;
  end: number;
}

const nonNames = new Set([
  "The", "This", "That", "They", "Their", "Students", "Student", "Learners",
  "Grade", "Reading", "Writing", "Speaking", "English", "Read", "Explain",
  "Use", "Can", "Needs", "ID", "Id", "Number",
  "A", "An", "I", "We", "You", "He", "She", "It", "These", "Those",
  "My", "Our", "His", "Her", "Both", "All", "Some", "Most", "Many",
  "Several", "One", "Two", "Three", "First", "Next", "Then", "Today",
  "Tomorrow", "Yesterday", "Everyone", "Someone", "Children", "Child",
  "Pupils", "Pupil", "Learner", "Teacher", "Teachers", "Class", "Group",
  "Groups", "Pairs", "Partner", "Partners", "Lesson", "Lessons", "Task",
  "Tasks", "Text", "Texts", "Frame", "Frames", "Sentence", "Sentences",
  "Word", "Words", "Worksheet", "Worksheets", "Activity", "Activities",
  "Objective", "Objectives", "Assessment", "Feedback", "Instruction",
  "Model", "Modeling", "Modelling", "Learning", "Listening", "Language",
  "Literacy", "Vocabulary", "Grammar", "Comprehension", "Evidence",
  "Support", "Science", "Math", "Mathematics",
  "Arabic", "Spanish", "Mandarin", "Chinese", "Cantonese", "Korean",
  "Japanese", "Vietnamese", "Hindi", "Urdu", "Bengali", "French",
  "Portuguese", "Russian", "Turkish", "Tagalog", "Thai", "Indonesian",
  "Malay", "Swahili", "German", "Italian", "Persian", "Farsi",
].map(word => word.toLowerCase()));

export function findPersonalDetails(text: string, { personPhrasing = false }: { personPhrasing?: boolean } = {}): PersonalDetail[] {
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
    if (value.split(/[ -]/).some(part => nonNames.has(part.toLowerCase()))) continue;
    add(value, match.index! + match[0].indexOf(value), "possible name");
  }
  // Only teacher observations opt into these broader heuristics. Pasted
  // lessons keep the narrow checks above because character names are normal.
  if (personPhrasing) {
    const word = String.raw`\p{Lu}[\p{L}\p{M}'’-]{0,30}`;
    const verbs = String.raw`can(?:['’]t)?|cannot|needs?|struggles?|wrote|said|is|was|uses?|has|have|had|could|does|did|reads?|writes?|explains?|says?|retells?|understands?|knows?|wants?|helps?|works?`;
    const sentenceSubject = new RegExp(String.raw`(?:^|[.!?\r\n])[ \t“‘"'(]*(${word})(?=[ \t]+(?:${verbs})\b)`, "gu");
    for (const match of text.matchAll(sentenceSubject)) {
      if (!nonNames.has(match[1].toLowerCase()))
        add(match[1], match.index! + match[0].lastIndexOf(match[1]), "possible name");
    }
    const list = new RegExp(String.raw`(?<![\p{L}\p{M}'’-])${word}(?:[ \t]*,[ \t]*${word})*(?:[ \t]*,)?[ \t]+and[ \t]+${word}(?![\p{L}\p{M}'’-])`, "gu");
    for (const match of text.matchAll(list)) {
      for (const item of match[0].matchAll(new RegExp(word, "gu"))) {
        if (!nonNames.has(item[0].toLowerCase()))
          add(item[0], match.index! + item.index!, "possible name");
      }
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

export function removePersonalDetail(text: string, detail: PersonalDetail): string {
  return text.slice(0, detail.start) + text.slice(detail.end);
}
