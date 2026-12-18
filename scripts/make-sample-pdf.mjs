// 연습용 회사 소개 HTML을 Microsoft Edge(헤드리스 모드)로 PDF로 저장하는 스크립트입니다.
// 실행: npm run make:sample-pdf
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const source = path.join(root, "scripts", "sample-doc", "company-intro.html");
const outDir = path.join(root, "docs");
const output = path.join(outDir, "연습용_회사소개서.pdf");

// Windows에 기본 설치된 Edge 위치 후보
const edgeCandidates = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
];
const edge = edgeCandidates.find((p) => existsSync(p));
if (!edge) {
  console.error("Microsoft Edge를 찾지 못했습니다.");
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
execFileSync(edge, [
  "--headless",
  "--disable-gpu",
  "--no-pdf-header-footer",
  `--print-to-pdf=${output}`,
  pathToFileURL(source).href,
]);
console.log(`PDF를 만들었습니다: ${path.relative(root, output)}`);
