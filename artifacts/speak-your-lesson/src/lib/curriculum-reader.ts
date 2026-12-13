/**
 * Read a teacher's curriculum file into plain text, entirely in the browser.
 * Nothing here sends a file, photo or text anywhere: the original stays on the
 * teacher's device and only the text they review is later sent to draft.
 */

export const CURRICULUM_TEXT_MAX = 24_000;
/** Mirrors the API's byte limit, which matters for non-Latin scripts. */
export const CURRICULUM_BYTES_MAX = 28_000;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_SCANNED_PDF_PAGES = 10;

export type ReadProgress = (message: string) => void;

export class CurriculumReadError extends Error {}

export function curriculumKind(file: File): "docx" | "pdf" | "text" | "image" | null {
  const name = file.name.toLowerCase();
  if (name.endsWith(".docx")) return "docx";
  if (name.endsWith(".pdf") || file.type === "application/pdf") return "pdf";
  if (name.endsWith(".txt") || name.endsWith(".md") || file.type === "text/plain") return "text";
  if (file.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/.test(name)) return "image";
  return null;
}

export function tidyText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function readCurriculumFile(file: File, progress: ReadProgress = () => {}): Promise<string> {
  if (file.size > MAX_FILE_BYTES)
    throw new CurriculumReadError(`${file.name} is larger than 20 MB. Try a smaller file or paste the text.`);
  const kind = curriculumKind(file);
  if (!kind)
    throw new CurriculumReadError(`${file.name} isn't a file Scaffold can read. Use Word (.docx), PDF, a text file or a photo.`);
  progress(`Reading ${file.name}…`);
  if (kind === "text") return tidyText(await file.text());
  if (kind === "docx") return readDocx(file);
  if (kind === "pdf") return readPdf(file, progress);
  return readPhotos([file], progress);
}

async function readDocx(file: File): Promise<string> {
  const { unzipSync, strFromU8 } = await import("fflate");
  let xml: string;
  try {
    const parts = unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter: (entry) => entry.name === "word/document.xml",
    });
    const body = parts["word/document.xml"];
    if (!body) throw new Error("missing body");
    xml = strFromU8(body);
  } catch {
    throw new CurriculumReadError(`${file.name} couldn't be opened. If it's an older .doc file, save it as .docx or paste the text.`);
  }
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const lines: string[] = [];
  // Paragraphs, including those inside tables, in reading order.
  for (const p of Array.from(doc.getElementsByTagNameNS(W, "p"))) {
    let line = "";
    const walk = (node: Element) => {
      for (const child of Array.from(node.children)) {
        if (child.namespaceURI === W && child.localName === "t") line += child.textContent ?? "";
        else if (child.namespaceURI === W && child.localName === "tab") line += " ";
        else if (child.namespaceURI === W && (child.localName === "br" || child.localName === "cr")) line += "\n";
        else if (!(child.namespaceURI === W && child.localName === "p")) walk(child);
      }
    };
    walk(p);
    lines.push(line);
  }
  return tidyText(lines.join("\n"));
}

async function loadPdf(file: File) {
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  try {
    return await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  } catch {
    throw new CurriculumReadError(`${file.name} couldn't be opened. If it has a password, remove it or paste the text.`);
  }
}

async function readPdf(file: File, progress: ReadProgress): Promise<string> {
  const pdf = await loadPdf(file);
  const pages: string[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const content = await (await pdf.getPage(n)).getTextContent();
    let page = "";
    for (const item of content.items) {
      if (!("str" in item)) continue;
      page += item.str + (item.hasEOL ? "\n" : "");
    }
    pages.push(page);
  }
  const text = tidyText(pages.join("\n\n"));
  // A scanned PDF has pictures of pages and almost no text: read it like photos.
  if (text.replace(/\s/g, "").length >= 40 * Math.min(pdf.numPages, 3)) return text;
  const count = Math.min(pdf.numPages, MAX_SCANNED_PDF_PAGES);
  progress(`This PDF is a scan, so Scaffold will read it like photos (${count} page${count === 1 ? "" : "s"})…`);
  const images: Blob[] = [];
  for (let n = 1; n <= count; n++) {
    const page = await pdf.getPage(n);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvas, viewport }).promise;
    images.push(await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("render"))), "image/png")));
  }
  const read = await readPhotos(images, progress);
  return pdf.numPages > count
    ? `${read}\n\n[Scaffold read the first ${count} pages of this scan.]`
    : read;
}

/** Photos are read on this device with a self-hosted engine; they are never uploaded. */
export async function readPhotos(images: Blob[], progress: ReadProgress = () => {}): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const base = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/ocr`;
  progress("Getting the photo reader ready (the first time takes a little longer)…");
  let worker;
  try {
    worker = await createWorker("eng", 1, {
      workerPath: `${base}/worker.min.js`,
      corePath: base,
      langPath: base,
      gzip: true,
      workerBlobURL: false,
    });
  } catch {
    throw new CurriculumReadError("The photo reader couldn't start in this browser. Try another browser, or paste the text instead.");
  }
  try {
    const pages: string[] = [];
    for (const [i, image] of images.entries()) {
      progress(images.length > 1 ? `Reading photo ${i + 1} of ${images.length}…` : "Reading your photo…");
      const { data } = await worker.recognize(await uprightImage(image));
      pages.push(data.text);
    }
    return tidyText(pages.join("\n\n"));
  } catch (error) {
    if (error instanceof CurriculumReadError) throw error;
    throw new CurriculumReadError("A photo couldn't be read. Try a clearer, straight-on photo in good light, or paste the text.");
  } finally {
    await worker.terminate();
  }
}

/**
 * Draw the photo onto a canvas: this applies the phone's rotation, scales very
 * large photos down for speed, and leaves location and camera details behind.
 */
async function uprightImage(image: Blob): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(image, { imageOrientation: "from-image" });
  } catch {
    throw new CurriculumReadError("This photo format couldn't be opened here. On iPhone, choose “Most Compatible” photos, or take a screenshot of the photo and add that.");
  }
  const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("canvas"))), "image/png"));
}

export function curriculumTooLong(text: string): boolean {
  return text.length > CURRICULUM_TEXT_MAX || new TextEncoder().encode(text).length > CURRICULUM_BYTES_MAX;
}
