/** Local-only extraction. Source, images and warnings are never persisted. */
export const CURRICULUM_TEXT_MAX = 24_000;
export const CURRICULUM_BYTES_MAX = 28_000;
export const READER_LIMITS = {
  files: 10,
  fileBytes: 20 * 1024 * 1024,
  totalBytes: 40 * 1024 * 1024,
  xmlBytes: 2 * 1024 * 1024,
  pdfPages: 40,
  scannedPages: 10,
  extractedCharacters: 60_000,
  imagePixels: 25_000_000,
  canvasPixels: 12_000_000,
} as const;
export type ReadProgress = (message: string) => void;
export interface ReadOptions {
  signal?: AbortSignal;
  onWarning?: (message: string) => void;
}
export class CurriculumReadError extends Error {}
const check = (options: ReadOptions) => {
  if (options.signal?.aborted)
    throw new DOMException("Reading cancelled", "AbortError");
};
export function validateCurriculumFiles(files: Blob[]) {
  if (files.length > READER_LIMITS.files)
    throw new CurriculumReadError(
      "Choose at most 10 files or photos at a time.",
    );
  if (files.some((f) => f.size > READER_LIMITS.fileBytes))
    throw new CurriculumReadError("Each file or photo must be at most 20 MB.");
  if (files.reduce((n, f) => n + f.size, 0) > READER_LIMITS.totalBytes)
    throw new CurriculumReadError(
      "Choose at most 40 MB of files or photos at a time.",
    );
}
export function curriculumKind(
  file: File,
): "docx" | "pdf" | "text" | "image" | null {
  const name = file.name.toLowerCase();
  if (name.endsWith(".docx")) return "docx";
  if (name.endsWith(".pdf") || file.type === "application/pdf") return "pdf";
  if (/\.(txt|md)$/.test(name) || file.type === "text/plain") return "text";
  if (
    file.type.startsWith("image/") ||
    /\.(jpe?g|png|webp|heic|heif)$/.test(name)
  )
    return "image";
  return null;
}
export function tidyText(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
function boundedText(text: string, options: ReadOptions) {
  const tidy = tidyText(text);
  if (tidy.length <= READER_LIMITS.extractedCharacters) return tidy;
  options.onWarning?.(
    "Only the first 60,000 extracted characters were read. Parts are missing; check the original and keep only this unit before continuing.",
  );
  const prefix = tidy.slice(0, READER_LIMITS.extractedCharacters);
  return prefix.slice(
    0,
    Math.max(prefix.lastIndexOf("\n"), prefix.lastIndexOf(" "), 0),
  );
}
export async function readCurriculumFile(
  file: File,
  progress: ReadProgress = () => {},
  options: ReadOptions = {},
): Promise<string> {
  validateCurriculumFiles([file]);
  check(options);
  const kind = curriculumKind(file);
  if (!kind)
    throw new CurriculumReadError(
      "Use Word (.docx), PDF, a text file or a photo.",
    );
  progress("Reading the file on this device…");
  if (kind === "text") return boundedText(await file.text(), options);
  if (kind === "docx") return readDocx(file, options);
  if (kind === "pdf") return readPdf(file, progress, options);
  return readPhotos([file], progress, options);
}
async function readDocx(file: File, options: ReadOptions) {
  const { unzipSync, strFromU8 } = await import("fflate");
  let xml: string;
  try {
    let oversized = false;
    const parts = unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter(entry) {
        if (entry.name !== "word/document.xml") return false;
        if (entry.originalSize > READER_LIMITS.xmlBytes) {
          oversized = true;
          return false;
        }
        return true;
      },
    });
    const body = parts["word/document.xml"];
    if (oversized || (body && body.length > READER_LIMITS.xmlBytes))
      throw new CurriculumReadError(
        "This Word document expands beyond the 2 MB text limit. Paste the relevant unit instead.",
      );
    if (!body) throw new Error("missing body");
    xml = strFromU8(body);
  } catch (error) {
    if (error instanceof CurriculumReadError) throw error;
    throw new CurriculumReadError(
      "This Word file could not be read. Save it as .docx or paste the relevant unit.",
    );
  }
  check(options);
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length)
    throw new CurriculumReadError(
      "This Word document contains unreadable text. Paste the unit instead.",
    );
  const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const lines: string[] = [];
  let length = 0;
  for (const p of Array.from(doc.getElementsByTagNameNS(W, "p"))) {
    const walker = doc.createTreeWalker(p, NodeFilter.SHOW_ELEMENT);
    let node: Node | null,
      line = "";
    while ((node = walker.nextNode())) {
      const element = node as Element;
      if (element.namespaceURI !== W) continue;
      if (element.localName === "t") line += element.textContent ?? "";
      if (["tab", "br", "cr"].includes(element.localName))
        line += element.localName === "tab" ? " " : "\n";
    }
    lines.push(line);
    length += line.length + 1;
    if (length > READER_LIMITS.extractedCharacters) break;
  }
  return boundedText(lines.join("\n"), options);
}
async function readPdf(
  file: File,
  progress: ReadProgress,
  options: ReadOptions,
) {
  options.onWarning?.(
    "Check diagrams, arrows, tables and reading order against the original. Extracted text may omit visual connections even on a page that has text.",
  );
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/ocr/pdf.worker.min.mjs`;
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    maxImageSize: READER_LIMITS.canvasPixels,
  });
  const abort = () => {
    void task.destroy();
  };
  options.signal?.addEventListener("abort", abort, { once: true });
  let reader: Awaited<ReturnType<typeof photoReader>> | undefined;
  try {
    const pdf = await task.promise;
    const count = Math.min(pdf.numPages, READER_LIMITS.pdfPages),
      pages: string[] = [];
    if (count < pdf.numPages)
      options.onWarning?.(
        `Only the first ${count} of ${pdf.numPages} PDF pages will be read. Check the omitted pages in the original.`,
      );
    let scans = 0,
      length = 0;
    for (let n = 1; n <= count; n++) {
      check(options);
      progress(`Reading PDF page ${n} of ${count} on this device…`);
      const page = await pdf.getPage(n);
      try {
        const content = await page.getTextContent();
        let text = tidyText(
          content.items
            .map((item) =>
              "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "",
            )
            .join(""),
        );
        if (text.replace(/\s/g, "").length < 40) {
          if (++scans > READER_LIMITS.scannedPages) {
            options.onWarning?.(
              `PDF page ${n} was not read: the 10 scanned-page limit was reached. Parts of this PDF are missing.`,
            );
            continue;
          }
          options.onWarning?.(
            `PDF page ${n} was read as an image in English. Check the OCR against the original; it can miss words and table order.`,
          );
          const natural = page.getViewport({ scale: 1 });
          const scale = Math.min(
            2,
            4096 / Math.max(natural.width, natural.height),
            Math.sqrt(
              READER_LIMITS.canvasPixels / (natural.width * natural.height),
            ),
          );
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.ceil(viewport.width));
          canvas.height = Math.max(1, Math.ceil(viewport.height));
          try {
            await page.render({ canvas, viewport }).promise;
            const image = await canvasBlob(canvas);
            reader ??= await photoReader(options);
            text = await reader.read(image);
          } finally {
            canvas.width = canvas.height = 0;
          }
        }
        pages.push(`[PDF page ${n}]\n${text}`);
        length += text.length;
        if (length > READER_LIMITS.extractedCharacters) {
          options.onWarning?.(
            "PDF extraction stopped at the text limit. Later pages were not read; check the original.",
          );
          break;
        }
      } finally {
        page.cleanup();
      }
    }
    return boundedText(pages.join("\n\n"), options);
  } catch (error) {
    check(options);
    if (error instanceof CurriculumReadError) throw error;
    throw new CurriculumReadError(
      "This PDF could not be fully read. Remove any password or paste the relevant unit; do not assume all pages were extracted.",
    );
  } finally {
    options.signal?.removeEventListener("abort", abort);
    await reader?.close();
    await task.destroy();
  }
}
async function photoReader(options: ReadOptions) {
  const { createWorker } = await import("tesseract.js");
  const base = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/ocr`;
  check(options);
  const worker = await createWorker("eng", 1, {
    workerPath: `${base}/worker.min.js`,
    corePath: base,
    langPath: base,
    gzip: true,
    workerBlobURL: false,
  });
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    options.signal?.removeEventListener("abort", abort);
    await worker.terminate();
  };
  const abort = () => {
    void close().catch(() => {});
  };
  options.signal?.addEventListener("abort", abort, { once: true });
  return {
    async read(image: Blob) {
      check(options);
      const result = await worker.recognize(await uprightImage(image));
      check(options);
      return result.data.text;
    },
    close,
  };
}
export async function readPhotos(
  images: Blob[],
  progress: ReadProgress = () => {},
  options: ReadOptions = {},
) {
  validateCurriculumFiles(images);
  check(options);
  progress("Getting the local English photo reader ready…");
  const reader = await photoReader(options);
  try {
    const pages: string[] = [];
    for (const [i, image] of images.entries()) {
      progress(`Reading photo ${i + 1} of ${images.length} on this device…`);
      pages.push(
        `[Photo ${i + 1} — English OCR, check the original]\n${await reader.read(image)}`,
      );
    }
    options.onWarning?.(
      "Photos were read in English. Check every page for missing words, reading order and names before sending.",
    );
    return boundedText(pages.join("\n\n"), options);
  } catch (error) {
    check(options);
    if (error instanceof CurriculumReadError) throw error;
    throw new CurriculumReadError(
      "The photo reader could not finish. Try a clearer image, another browser, or paste the text.",
    );
  } finally {
    await reader.close();
  }
}
function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new CurriculumReadError("The image could not be read.")),
      "image/png",
    ),
  );
}
async function uprightImage(image: Blob) {
  const bitmap = await createImageBitmap(image, {
    imageOrientation: "from-image",
  }).catch(() => {
    throw new CurriculumReadError(
      "This photo format could not be opened. Use a JPEG, PNG or screenshot.",
    );
  });
  try {
    if (bitmap.width * bitmap.height > READER_LIMITS.imagePixels)
      throw new CurriculumReadError(
        "This photo exceeds 25 megapixels. Resize it or use a screenshot.",
      );
    const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    try {
      canvas
        .getContext("2d")!
        .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return await canvasBlob(canvas);
    } finally {
      canvas.width = canvas.height = 0;
    }
  } finally {
    bitmap.close();
  }
}
export function curriculumTooLong(text: string) {
  return (
    text.length > CURRICULUM_TEXT_MAX ||
    new TextEncoder().encode(text).length > CURRICULUM_BYTES_MAX
  );
}
