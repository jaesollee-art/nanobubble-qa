// docs/ 폴더의 PDF에서 글자를 쪽별로 꺼내 lib/generated/doc-pages.json 파일 하나로 저장하는 스크립트입니다.
// npm run dev / npm run build 전에 자동으로 실행되므로, 자료를 바꾸면 다음 실행 때 자동 반영됩니다.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { extractText, getDocumentProxy } from "unpdf";

const MAX_FILES = 20; // PRD 6번: 자료는 최대 20개 파일

const root = process.cwd();
const docsDir = path.join(root, "docs");
const outFile = path.join(root, "lib", "generated", "doc-pages.json");

const pdfFiles = readdirSync(docsDir)
  .filter((name) => name.toLowerCase().endsWith(".pdf"))
  .sort();

if (pdfFiles.length === 0) {
  console.error("docs/ 폴더에 PDF가 없습니다.");
  process.exit(1);
}
if (pdfFiles.length > MAX_FILES) {
  console.error(`PDF는 최대 ${MAX_FILES}개까지만 넣을 수 있습니다. (현재 ${pdfFiles.length}개)`);
  process.exit(1);
}

const pages = [];
for (const fileName of pdfFiles) {
  const data = new Uint8Array(readFileSync(path.join(docsDir, fileName)));
  const pdf = await getDocumentProxy(data);
  const { text } = await extractText(pdf, { mergePages: false });
  const document = fileName.replace(/\.pdf$/i, "");

  // 쪽 번호는 PDF 파일 기준(뷰어에 표시되는 번호, 1부터 시작)
  text.forEach((pageText, index) => {
    const trimmed = pageText.trim();
    if (trimmed.length === 0) {
      console.warn(`경고: ${fileName} ${index + 1}쪽에서 글자를 찾지 못했습니다. 스캔한 PDF일 수 있습니다.`);
    }
    pages.push({ document, page: index + 1, text: trimmed });
  });
}

mkdirSync(path.dirname(outFile), { recursive: true });
writeFileSync(outFile, JSON.stringify(pages, null, 2) + "\n", "utf8");
console.log(`PDF ${pdfFiles.length}개, 총 ${pages.length}쪽의 글자를 뽑았습니다: ${path.relative(root, outFile)}`);
