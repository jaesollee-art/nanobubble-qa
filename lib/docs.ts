// 빌드 전에 scripts/extract-pdf-text.mjs가 만든 "쪽별 자료 글자"를 불러옵니다.
import pagesJson from "./generated/doc-pages.json";

/** PDF 한 쪽의 글자 */
export type DocPage = {
  /** 문서명 (PDF 파일 이름에서 .pdf를 뺀 것) */
  document: string;
  /** PDF 파일 기준 쪽 번호 (1부터 시작) */
  page: number;
  /** 그 쪽에서 뽑은 글자 */
  text: string;
};

export const docPages: DocPage[] = pagesJson;
