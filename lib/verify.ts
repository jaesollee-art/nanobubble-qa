// AI가 돌려준 답과 근거가 실제 자료와 맞는지 앱이 직접 검사하는 기능입니다. (PLAN 작업 4)
// - 근거 원문이 그 문서·그 쪽에 글자 그대로 있는지 검사합니다. (공백·줄바꿈 차이는 무시)
// - 근거 원문이 한 문장(또는 표의 한 행) 이내인지 검사합니다.
// - 근거 원문이 답과 관련된 내용인지(겹치는 낱말이 있는지) 검사합니다.
// - 답에 나온 수치가 "단위까지 그대로" 근거 원문에 있는지, 같은 항목의 값인지 검사합니다.
// - 통과한 근거가 하나도 없거나 수치·단위가 맞지 않으면 "자료에서 확인되지 않습니다"로 바꿉니다.
import type { DocPage } from "./docs";

export const NOT_FOUND = "자료에서 확인되지 않습니다";
export const MAX_CITATIONS = 3;

/** 근거 원문이 답과 관련 있다고 볼 최소 "겹치는 두 글자 묶음" 수 */
const MIN_SHARED_BIGRAMS = 2;

/** 근거 원문 한 개의 최대 길이 (공백 제외 글자 수). 여러 문장이나 쪽 전체를 근거로 드는 것을 막음 */
const MAX_QUOTE_LENGTH = 150;

/** 문장 끝 표시 ("~다." "~요." 등. 82.5 같은 소수점은 제외) */
const SENTENCE_END = /[다요음함임]\.(?!\d)/g;

/**
 * 근거 원문이 한 문장(또는 표의 한 행) 이내인지.
 * - 문장이면: 문장 끝 표시가 맨 끝에 하나만 있어야 함 ("A다. B다." 같은 두 문장은 거름)
 * - 문장 끝 표시가 없으면(표의 행 등): PDF의 한 줄 안에 들어 있어야 함 (표 전체를 한 근거로 드는 것을 거름)
 */
function isSingleSentence(normalizedQuote: string, page: DocPage): boolean {
  if (normalizedQuote.length > MAX_QUOTE_LENGTH) return false;
  const ends = normalizedQuote.match(SENTENCE_END) ?? [];
  if (ends.length === 0) {
    return page.text.split("\n").some((line) => normalizeText(line).includes(normalizedQuote));
  }
  return ends.length === 1 && /[다요음함임]\.$/.test(normalizedQuote);
}

/** 근거 하나: [문서명, 쪽 번호]와 원문 한 문장 */
export type Citation = {
  document: string;
  page: number;
  quote: string;
};

/** AI가 돌려준 답 (검사 전) */
export type RawAnswer = {
  answer: string;
  citations: Citation[];
};

/** 화면에 보여 줄 답 (검사 후) */
export type CheckedAnswer = {
  answer: string;
  citations: Citation[];
  /** 자료에서 근거를 찾았는지 여부 */
  found: boolean;
};

/** 비교용으로 공백·줄바꿈을 모두 없앤 글자 */
export function normalizeText(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, "");
}

/** 문서명 비교용 (.pdf 확장자와 공백 차이 무시) */
function normalizeDocName(name: string): string {
  return normalizeText(name).replace(/\.pdf$/i, "");
}

// 수치와 바로 뒤의 단위를 함께 찾는 규칙
// - 수치: 82.5 / 2,400 / 1/5 처럼 소수점·쉼표·분수 포함
// - 단위: %, ℃, nm, m³, kW, ppm, Bq/kg 같은 기호·영문 단위와,
//         개월·년·명·건·원처럼 정해 둔 한글 단위 (그 밖의 한글 조사 "이고" "을" 등은 단위로 보지 않음)
//   한글 단위는 긴 것부터 적음 (개월이 개보다, 억원이 원보다 먼저)
const KOREAN_UNITS = "개월|시간|만원|억원|천원|조원|호기|년|월|일|분|초|명|건|개|회|배|원|대|곳|종|차|톤|위";
const QUANTITY_PATTERN = new RegExp(
  `(\\d+(?:[.,]\\d+)*(?:\\/\\d+(?:[.,]\\d+)*)?)\\s*(%|‰|℃|°C?|${KOREAN_UNITS}|[A-Za-zµμ]+[²³]?(?:\\/[A-Za-z]+[²³]?)?)?`,
  "g",
);

/** 글자 속의 "수치|단위" 목록 (예: "82.5|%", "18|kW", "6|개월", "27|명") */
export function extractQuantities(text: string): string[] {
  return [...text.normalize("NFC").matchAll(QUANTITY_PATTERN)].map((m) => `${m[1]}|${m[2] ?? ""}`);
}

/** 수치가 무엇의 값인지 볼 때 앞쪽으로 살피는 최대 글자 수 (공백 제외) */
const CONTEXT_CHARS = 20;

/** 뒤쪽으로 살피는 최대 글자 수. 수치에 붙은 동사("을 등록했고")까지만 보고, 문장 뒤쪽 낱말은 보지 않음 */
const AFTER_CONTEXT_CHARS = 8;

/** 값이 다른 것끼리 짝지은 쪽이 이만큼 이상 더 잘 맞아야 "뒤바뀜"으로 봄 (우연히 겹친 낱말로 맞는 답을 거르지 않게) */
const SWAP_MARGIN = 2;

/** 수치 하나와, 그 수치가 무엇의 값인지 알려 주는 앞뒤 낱말(두 글자 묶음) */
type LabeledQuantity = { key: string; label: Set<string> };

/**
 * 글자 속 수치마다 "무엇의 값인지"를 알려 주는 앞뒤 낱말을 붙여 돌려줍니다.
 * - 문장·쉼표·줄 단위로 나눈 뒤, 수치 앞의 낱말(앞 수치 뒤부터)을 그 수치의 이름표로 봄
 *   예: "임직원은 총 27명이고 그중 연구 인력은 15명이다" → 27명: "임직원은 총", 15명: "이고 그중 연구 인력은"
 * - 마디의 마지막 수치는 뒤의 낱말도 이름표에 더함 (예: "특허 3건을 등록했고" → "특허" + "을 등록했고")
 * - Cs-137, ISO 9001처럼 영문에 붙은 번호는 이름의 일부로 보고 경계로 쓰지 않음
 */
function labelQuantities(text: string): LabeledQuantity[] {
  const result: LabeledQuantity[] = [];
  for (const part of text.normalize("NFC").split(/\n|,(?!\d)|[.!?](?!\d)/)) {
    const measures = [...part.matchAll(QUANTITY_PATTERN)].filter(
      (m) => !/[A-Za-z][-\s]?$/.test(part.slice(0, m.index)),
    );
    measures.forEach((m, i) => {
      const prev = measures[i - 1];
      const start = prev ? prev.index + prev[0].length : 0;
      const label = bigrams(normalizeText(part.slice(start, m.index)).slice(-CONTEXT_CHARS));
      if (i === measures.length - 1) {
        const after = normalizeText(part.slice(m.index + m[0].length)).slice(0, AFTER_CONTEXT_CHARS);
        for (const b of bigrams(after)) label.add(b);
      }
      result.push({ key: `${m[1]}|${m[2] ?? ""}`, label });
    });
  }
  return result;
}

/** 비교할 근거 속 수치가 이보다 많으면 항목 검사를 건너뜀 (짝짓기 계산이 너무 커지는 것을 막음) */
const MAX_LABEL_CANDIDATES = 16;

/**
 * 답의 수치들이 근거에서도 같은 항목의 값인지 봅니다.
 * (예: "연구 인력은 27명" → 근거에서 "연구 인력은" 뒤의 수치는 15명이므로 걸러짐)
 * - 답의 수치와 근거 속 수치를 하나씩 짝지을 때, "값이 같은 것끼리" 짝지은 것보다
 *   "값이 다른 것과" 짝지은 쪽이 이름표가 확실히(SWAP_MARGIN 이상) 더 잘 맞으면 수치가 뒤바뀐 것으로 보고 걸러냄
 * - 수치를 하나씩 따로 보지 않고 한꺼번에 짝지으므로, 문장 앞의 주제어("실증 시험은 …")처럼
 *   한 수치에만 붙지 않는 낱말 때문에 맞는 답을 거르지 않음
 * - 여러 수치에 공통으로 붙는 낱말(예: 표의 "제거율")은 구별에 쓰지 않음
 */
function quantitiesMatchLabels(answer: string, quotes: string[]): boolean {
  const candidates = quotes.flatMap(labelQuantities);
  const asked = labelQuantities(answer);
  if (asked.length === 0 || candidates.length > MAX_LABEL_CANDIDATES) return true;

  const seenIn = new Map<string, number>();
  for (const c of candidates) for (const b of c.label) seenIn.set(b, (seenIn.get(b) ?? 0) + 1);
  for (const c of candidates) c.label = new Set([...c.label].filter((b) => seenIn.get(b) === 1));

  const score = asked.map((a) =>
    candidates.map((c) => [...c.label].filter((b) => a.label.has(b)).length),
  );

  // 답의 수치를 근거 속 수치에 하나씩(중복 없이) 짝지었을 때 이름표가 겹치는 정도의 최댓값
  function bestPairing(sameValueOnly: boolean): number {
    const memo = new Map<string, number>();
    const go = (i: number, used: number): number => {
      if (i === asked.length) return 0;
      const id = `${i}|${used}`;
      const cached = memo.get(id);
      if (cached !== undefined) return cached;
      let best = go(i + 1, used); // 짝 없이 두기
      candidates.forEach((c, j) => {
        if (used & (1 << j)) return;
        if (sameValueOnly && c.key !== asked[i].key) return;
        best = Math.max(best, score[i][j] + go(i + 1, used | (1 << j)));
      });
      memo.set(id, best);
      return best;
    };
    return go(0, 0);
  }

  return bestPairing(false) - bestPairing(true) < SWAP_MARGIN;
}

/** 두 글자씩 묶은 목록 (공백·문장부호 제외). 답과 근거가 관련 있는지 볼 때 씀 */
function bigrams(text: string): Set<string> {
  const chars = normalizeText(text).replace(/[.,!?;:()"'“”‘’·…\-]/g, "");
  const result = new Set<string>();
  for (let i = 0; i < chars.length - 1; i++) result.add(chars.slice(i, i + 2));
  return result;
}

/** 근거 원문이 답과 관련 있는 내용인지 (겹치는 두 글자 묶음이 충분한지) */
function isRelated(answer: string, quote: string): boolean {
  const answerBigrams = bigrams(answer);
  let shared = 0;
  for (const b of bigrams(quote)) {
    if (answerBigrams.has(b) && ++shared >= MIN_SHARED_BIGRAMS) return true;
  }
  return false;
}

const notFound = (): CheckedAnswer => ({ answer: NOT_FOUND, citations: [], found: false });

/** 근거 하나가 실제 자료의 그 쪽에 글자 그대로 있으면 그 쪽을 돌려줍니다. */
function findCitedPage(citation: Citation, pages: DocPage[]): DocPage | undefined {
  const quote = normalizeText(citation.quote);
  if (quote.length < 5) return undefined; // 너무 짧은 원문은 근거로 보지 않음
  const page = pages.find(
    (p) =>
      normalizeDocName(p.document) === normalizeDocName(citation.document) &&
      p.page === citation.page,
  );
  if (!page || !normalizeText(page.text).includes(quote)) return undefined;
  // 여러 문장·표 전체는 근거로 보지 않음 (PRD 5번: 근거마다 원문 1문장)
  return isSingleSentence(quote, page) ? page : undefined;
}

/** AI의 답과 근거를 실제 자료와 대조해 검사합니다. */
export function checkAnswer(raw: RawAnswer, pages: DocPage[]): CheckedAnswer {
  const answer = raw.answer.trim();
  if (answer.length === 0 || answer.startsWith(NOT_FOUND)) return notFound();

  // 1) 근거 검사: 실제로 그 쪽에 있고, 답과 관련 있는 원문만 남김 (같은 근거는 한 번만, 최대 3개)
  const seen = new Set<string>();
  const verified: Citation[] = [];
  for (const citation of raw.citations) {
    const page = findCitedPage(citation, pages);
    if (!page || !isRelated(answer, citation.quote)) continue;
    const key = `${page.document}|${page.page}|${normalizeText(citation.quote)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    verified.push({ ...citation, document: page.document });
    if (verified.length === MAX_CITATIONS) break;
  }
  if (verified.length === 0) return notFound();

  // 2) 수치 검사: 답에 나온 수치는 단위까지 그대로, 근거로 든 원문 안에 있어야 함
  //    (같은 쪽의 다른 수치로 바꿔 답하거나 kW→MW, 6개월→6년처럼 단위를 바꾸면 걸러짐)
  const allowed = new Set(verified.flatMap((c) => extractQuantities(c.quote)));
  const allMatch = extractQuantities(answer).every((q) => allowed.has(q));
  if (!allMatch) return notFound();

  // 3) 항목 검사: 수치가 근거에서도 같은 항목의 값이어야 함
  //    (근거 속 다른 항목의 수치로 답하거나, 두 항목의 수치를 맞바꾸면 걸러짐)
  if (!quantitiesMatchLabels(answer, verified.map((c) => c.quote))) return notFound();

  return { answer, citations: verified, found: true };
}
