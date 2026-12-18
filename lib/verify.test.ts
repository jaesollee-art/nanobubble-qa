// 근거 검사 기능의 핵심 동작만 가볍게 시험합니다. 실행: npm test
import { describe, expect, it } from "vitest";
import type { DocPage } from "./docs";
import { NOT_FOUND, checkAnswer } from "./verify";

// 시험용 자료 (PDF에서 뽑은 것처럼 문장 중간에 줄바꿈이 들어 있음)
const pages: DocPage[] = [
  {
    document: "회사소개서",
    page: 1,
    text: "본사는 대전광역시 유성구에 있으며, 임직원은 총 27명이고 그중 연구 인력은 15명이다.",
  },
  {
    document: "회사소개서",
    page: 2,
    text:
      "당사 공정의 감용률은 82.5%로, 처리 전 폐기물 부피를 5분의 1 이하로 줄일 수 있\n다.\n" +
      "항목 측정값\nCs-137 제거율 96.3%\nCo-60 제거율 91.8%\n장비 소비 전력 18 kW",
  },
  {
    document: "회사소개서",
    page: 3,
    text:
      "당사는 2025년 4월부터 6개월 동안 실증 시험을 진행했다.\n" +
      "당사는 2025년 4월부터 6개월 동안 가상의 연구용 원자로 시설에서 실증 시험을 진행했다.\n" +
      "당사는 나노버블 제염 관련 특허 3건을 등록했고, 2건을 출원 중이다.",
  },
];

const 특허근거 = {
  document: "회사소개서",
  page: 3,
  quote: "당사는 나노버블 제염 관련 특허 3건을 등록했고, 2건을 출원 중이다.",
};

const 감용률근거 = {
  document: "회사소개서",
  page: 2,
  quote: "당사 공정의 감용률은 82.5%로, 처리 전 폐기물 부피를 5분의 1 이하로 줄일 수 있다.",
};

describe("근거 검사", () => {
  it("실제 자료에 있는 원문과 수치는 통과한다 (줄바꿈·공백 차이와 .pdf 표기는 무시)", () => {
    const result = checkAnswer(
      {
        answer: "감용률은 82.5%로, 폐기물 부피를 5분의 1 이하로 줄일 수 있습니다.",
        citations: [{ ...감용률근거, document: "회사소개서.pdf" }],
      },
      pages,
    );
    expect(result.found).toBe(true);
    expect(result.citations).toHaveLength(1);
  });

  it("표의 한 행도 근거로 통과한다", () => {
    const result = checkAnswer(
      {
        answer: "Co-60 제거율은 91.8%입니다.",
        citations: [{ document: "회사소개서", page: 2, quote: "Co-60 제거율  91.8%" }],
      },
      pages,
    );
    expect(result.found).toBe(true);
  });

  it("한글 단위(명)가 붙은 수치도 통과한다", () => {
    const result = checkAnswer(
      {
        answer: "임직원은 총 27명입니다.",
        citations: [
          { document: "회사소개서", page: 1, quote: "임직원은 총 27명이고 그중 연구 인력은 15명이다." },
        ],
      },
      pages,
    );
    expect(result.found).toBe(true);
  });

  it("지어낸 원문은 걸러지고, 남은 근거가 없으면 '확인되지 않음'이 된다", () => {
    const result = checkAnswer(
      {
        answer: "감용률은 82.5%입니다.",
        citations: [{ document: "회사소개서", page: 2, quote: "감용률은 업계 최고 수준이다." }],
      },
      pages,
    );
    expect(result).toEqual({ answer: NOT_FOUND, citations: [], found: false });
  });

  it("쪽 번호가 틀린 근거는 걸러진다", () => {
    const result = checkAnswer(
      { answer: "감용률은 82.5%입니다.", citations: [{ ...감용률근거, page: 1 }] },
      pages,
    );
    expect(result.found).toBe(false);
  });

  it("답의 수치가 자료와 다르면 '확인되지 않음'이 된다", () => {
    const result = checkAnswer(
      { answer: "감용률은 약 83%입니다.", citations: [감용률근거] },
      pages,
    );
    expect(result.found).toBe(false);
  });

  it("같은 쪽에 있는 다른 항목의 수치로 답하면 걸러진다", () => {
    // 96.3%는 같은 2쪽에 있지만 Cs-137의 값이고, 근거로 든 Co-60 행에는 없음
    const result = checkAnswer(
      {
        answer: "Co-60 제거율은 96.3%입니다.",
        citations: [{ document: "회사소개서", page: 2, quote: "Co-60 제거율 91.8%" }],
      },
      pages,
    );
    expect(result.found).toBe(false);
  });

  it("수치는 같아도 단위가 바뀌면 걸러진다", () => {
    const result = checkAnswer(
      {
        answer: "장비 소비 전력은 18 MW입니다.",
        citations: [{ document: "회사소개서", page: 2, quote: "장비 소비 전력 18 kW" }],
      },
      pages,
    );
    expect(result.found).toBe(false);
  });

  it("'5분의 1'을 '1/5'로 바꿔 쓰면 걸러진다", () => {
    const result = checkAnswer(
      { answer: "폐기물 부피를 1/5 이하로 줄일 수 있습니다.", citations: [감용률근거] },
      pages,
    );
    expect(result.found).toBe(false);
  });

  it("답과 관계없는 원문은 근거에서 빠진다", () => {
    const result = checkAnswer(
      {
        answer: "Co-60 제거율은 91.8%입니다.",
        citations: [
          { document: "회사소개서", page: 2, quote: "Co-60 제거율 91.8%" },
          { document: "회사소개서", page: 1, quote: "본사는 대전광역시 유성구에 있으며," },
        ],
      },
      pages,
    );
    expect(result.found).toBe(true);
    expect(result.citations).toHaveLength(1);
    expect(result.citations[0].quote).toBe("Co-60 제거율 91.8%");
  });

  it("여러 문장을 한꺼번에 근거로 들면 걸러진다", () => {
    const result = checkAnswer(
      {
        answer: "감용률은 82.5%이고, Cs-137 제거율은 96.3%입니다.",
        citations: [
          {
            document: "회사소개서",
            page: 2,
            quote:
              "당사 공정의 감용률은 82.5%로, 처리 전 폐기물 부피를 5분의 1 이하로 줄일 수 있다. 항목 측정값 Cs-137 제거율 96.3%",
          },
        ],
      },
      pages,
    );
    expect(result.found).toBe(false);
  });

  it("표 전체를 한 근거로 들면 걸러진다", () => {
    const result = checkAnswer(
      {
        answer: "Cs-137 제거율은 96.3%, Co-60 제거율은 91.8%입니다.",
        citations: [
          { document: "회사소개서", page: 2, quote: "항목 측정값 Cs-137 제거율 96.3% Co-60 제거율 91.8%" },
        ],
      },
      pages,
    );
    expect(result.found).toBe(false);
  });

  it("한글 단위가 바뀌면 걸러진다 (6개월 → 6년, 15명 → 15건)", () => {
    const 기간 = checkAnswer(
      {
        answer: "실증 시험은 6년 동안 진행했습니다.",
        citations: [{ document: "회사소개서", page: 3, quote: "당사는 2025년 4월부터 6개월 동안 실증 시험을 진행했다." }],
      },
      pages,
    );
    const 인원 = checkAnswer(
      {
        answer: "연구 인력은 15건입니다.",
        citations: [{ document: "회사소개서", page: 1, quote: "임직원은 총 27명이고 그중 연구 인력은 15명이다." }],
      },
      pages,
    );
    expect(기간.found).toBe(false);
    expect(인원.found).toBe(false);
  });

  it("근거 속 다른 항목의 수치로 답하면 걸러진다 (연구 인력에 27명)", () => {
    const result = checkAnswer(
      {
        answer: "연구 인력은 27명입니다.",
        citations: [{ document: "회사소개서", page: 1, quote: "임직원은 총 27명이고 그중 연구 인력은 15명이다." }],
      },
      pages,
    );
    expect(result.found).toBe(false);
  });

  it("두 항목의 수치를 맞바꾸면 걸러진다 (등록·출원, 표의 두 행)", () => {
    const 특허 = checkAnswer(
      { answer: "특허 2건을 등록했고, 3건을 출원 중입니다.", citations: [특허근거] },
      pages,
    );
    const 표 = checkAnswer(
      {
        answer: "Cs-137 제거율은 91.8%, Co-60 제거율은 96.3%입니다.",
        citations: [
          { document: "회사소개서", page: 2, quote: "Cs-137 제거율 96.3%" },
          { document: "회사소개서", page: 2, quote: "Co-60 제거율 91.8%" },
        ],
      },
      pages,
    );
    expect(특허.found).toBe(false);
    expect(표.found).toBe(false);
  });

  it("말을 바꿔 써도 수치와 항목이 맞으면 통과한다", () => {
    const answers = [
      { answer: "연구 인력은 15명입니다.", citations: [{ document: "회사소개서", page: 1, quote: "임직원은 총 27명이고 그중 연구 인력은 15명이다." }] },
      { answer: "등록 특허는 3건이고 출원 중인 특허는 2건입니다.", citations: [특허근거] },
      { answer: "특허 3건을 등록했고, 2건을 출원 중입니다.", citations: [특허근거] },
      { answer: "실증 시험은 2025년 4월부터 6개월 동안 진행했습니다.", citations: [{ document: "회사소개서", page: 3, quote: "당사는 2025년 4월부터 6개월 동안 실증 시험을 진행했다." }] },
      { answer: "실증 시험 기간은 2025년 4월부터 6개월 동안입니다.", citations: [{ document: "회사소개서", page: 3, quote: "당사는 2025년 4월부터 6개월 동안 가상의 연구용 원자로 시설에서 실증 시험을 진행했다." }] },
      { answer: "임직원은 총 27명이고, 그중 연구 인력은 15명입니다.", citations: [{ document: "회사소개서", page: 1, quote: "임직원은 총 27명이고 그중 연구 인력은 15명이다." }] },
      {
        answer: "핵종별 제거율은 Cs-137 96.3%, Co-60 91.8%입니다.",
        citations: [
          { document: "회사소개서", page: 2, quote: "Cs-137 제거율 96.3%" },
          { document: "회사소개서", page: 2, quote: "Co-60 제거율 91.8%" },
        ],
      },
    ];
    for (const raw of answers) expect(checkAnswer(raw, pages).found, raw.answer).toBe(true);
  });

  it("'자료에서 확인되지 않습니다' 답은 근거 없이 그대로 돌려준다", () => {
    const result = checkAnswer({ answer: NOT_FOUND, citations: [감용률근거] }, pages);
    expect(result).toEqual({ answer: NOT_FOUND, citations: [], found: false });
  });
});
