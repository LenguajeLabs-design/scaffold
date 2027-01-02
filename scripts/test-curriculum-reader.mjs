import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { build } = createRequire(
  path.join(root, "artifacts/api-server/package.json"),
)("esbuild");
const require = createRequire(
  path.join(root, "artifacts/speak-your-lesson/package.json"),
);
globalThis.__pages = [];
globalThis.__ocr = 0;
globalThis.__destroyed = 0;
globalThis.__closed = 0;
const built = await build({
  entryPoints: [
    path.join(root, "artifacts/speak-your-lesson/src/lib/curriculum-reader.ts"),
  ],
  bundle: true,
  platform: "browser",
  format: "esm",
  write: false,
  define: { "import.meta.env.BASE_URL": '"/"' },
  plugins: [
    {
      name: "local-reader-fixtures",
      setup(b) {
        b.onResolve({ filter: /^(pdfjs-dist|tesseract.js)$/ }, (args) => ({
          path: args.path,
          namespace: "reader",
        }));
        b.onResolve({ filter: /^fflate$/ }, () => ({
          path: require.resolve("fflate"),
        }));
        b.onLoad({ filter: /.*/, namespace: "reader" }, (args) => ({
          contents:
            args.path === "pdfjs-dist"
              ? `export const GlobalWorkerOptions={}; export const getDocument=()=>({destroy:async()=>{globalThis.__destroyed++},promise:Promise.resolve({numPages:globalThis.__pages.length,getPage:async(n)=>({getTextContent:async()=>({items:globalThis.__pages[n-1]?[{str:globalThis.__pages[n-1],hasEOL:true}]:[]}),getViewport:({scale})=>({width:600*scale,height:800*scale}),render:()=>({promise:Promise.resolve()}),cleanup(){}})})})`
              : `export const createWorker=async(lang,mode,options)=>{if(!options.workerPath.startsWith('/ocr/')||!options.langPath.startsWith('/ocr'))throw Error('external OCR');return{recognize:async()=>{globalThis.__ocr++;if(globalThis.__abortDuringOcr)globalThis.__abortDuringOcr.abort();return{data:{text:'Fictional OCR words from a scanned page.'}}},terminate:async()=>{globalThis.__closed++}}}`,
        }));
      },
    },
  ],
});
const reader = await import(
  `data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`
);
const { READER_LIMITS: L } = reader;
assert.throws(
  () => reader.validateCurriculumFiles(Array(11).fill({ size: 1 })),
  /10/,
);
assert.throws(
  () => reader.validateCurriculumFiles([{ size: L.fileBytes + 1 }]),
  /20 MB/,
);
assert.throws(
  () =>
    reader.validateCurriculumFiles(Array(3).fill({ size: 15 * 1024 * 1024 })),
  /40 MB/,
);
assert.equal(reader.curriculumTooLong("x".repeat(24000)), false);
assert.equal(reader.curriculumTooLong("x".repeat(24001)), true);
assert.equal(reader.curriculumTooLong("漢".repeat(10000)), true);
const warnings = [];
const long = await reader.readCurriculumFile(
  new File(["word ".repeat(14000)], "fictional.txt"),
  () => {},
  { onWarning: (w) => warnings.push(w) },
);
assert.ok(long.length <= L.extractedCharacters);
assert.ok(warnings.some((w) => /first 60,000/.test(w)));
const { zipSync, strToU8 } = require("fflate");
const zip = zipSync({
  "word/document.xml": strToU8("x".repeat(L.xmlBytes + 1)),
});
await assert.rejects(
  () => reader.readCurriculumFile(new File([zip], "fictional.docx")),
  /2 MB/,
);
globalThis.document = {
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => ({ drawImage() {} }),
    toBlob: (cb) => cb(new Blob(["fictional image"])),
  }),
};
globalThis.createImageBitmap = async () => ({
  width: 100,
  height: 100,
  close() {},
});
const pdf = new File(["fictional PDF fixture"], "fictional.pdf", {
  type: "application/pdf",
});
globalThis.__pages = [
  "A cover with enough readable text to keep the old whole-document heuristic from attempting OCR.",
  "",
];
const mixedWarnings = [];
const mixed = await reader.readCurriculumFile(pdf, () => {}, {
  onWarning: (w) => mixedWarnings.push(w),
});
assert.match(mixed, /PDF page 1/);
assert.match(mixed, /PDF page 2[\s\S]*Fictional OCR words/);
assert.equal(globalThis.__ocr, 1);
assert.ok(mixedWarnings.some((w) => /page 2.*image in English/.test(w)));
globalThis.__pages = Array(41).fill(
  "A fictional page containing enough readable text to avoid any unnecessary OCR processing.",
);
const partialWarnings = [];
const partial = await reader.readCurriculumFile(pdf, () => {}, {
  onWarning: (w) => partialWarnings.push(w),
});
assert.match(partial, /PDF page 40/);
assert.doesNotMatch(partial, /PDF page 41/);
assert.ok(partialWarnings.some((w) => /first 40 of 41/.test(w)));
globalThis.__pages = Array(11).fill("");
globalThis.__ocr = 0;
const scanWarnings = [];
await reader.readCurriculumFile(pdf, () => {}, {
  onWarning: (w) => scanWarnings.push(w),
});
assert.equal(globalThis.__ocr, 10);
assert.ok(scanWarnings.some((w) => /page 11 was not read/.test(w)));
const abort = new AbortController();
abort.abort();
await assert.rejects(
  () =>
    reader.readPhotos([new Blob(["image"])], () => {}, {
      signal: abort.signal,
    }),
  { name: "AbortError" },
);
globalThis.createImageBitmap = async () => ({
  width: 6000,
  height: 5000,
  close() {},
});
await assert.rejects(
  () => reader.readPhotos([new Blob(["image"])]),
  /25 megapixels/,
);
globalThis.createImageBitmap = async () => ({
  width: 100,
  height: 100,
  close() {},
});
const during = new AbortController();
globalThis.__abortDuringOcr = during;
const closed = globalThis.__closed;
await assert.rejects(
  () =>
    reader.readPhotos([new Blob(["image"])], () => {}, {
      signal: during.signal,
    }),
  { name: "AbortError" },
);
assert.equal(
  globalThis.__closed,
  closed + 1,
  "cancelled workers terminate exactly once",
);
assert.ok(globalThis.__destroyed >= 3);
console.log(
  "PASS: file/count/aggregate/expanded-DOCX/pixel/text bounds, mixed-PDF page OCR, omitted-page warnings, 40-page/10-scan caps, local-only OCR assets and cancellation cleanup. No files uploaded or AI calls.",
);
