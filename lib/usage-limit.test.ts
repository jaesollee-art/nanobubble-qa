// 하루 질문 수 제한의 핵심 동작만 가볍게 시험합니다. 실행: npm test
import { describe, expect, it } from "vitest";
import { takeQuestionQuota, todayInKorea, type CounterStore } from "./usage-limit";

/** 시험용 가짜 저장소 (Supabase 대신 메모리에 숫자를 셈) */
function fakeStore(): CounterStore & { counts: Map<string, number> } {
  const counts = new Map<string, number>();
  return {
    counts,
    async increment(day) {
      const next = (counts.get(day) ?? 0) + 1;
      counts.set(day, next);
      return next;
    },
  };
}

describe("하루 질문 수 제한", () => {
  it("상한까지는 통과하고, 상한을 넘는 질문부터 막는다", async () => {
    const store = fakeStore();
    const now = new Date("2026-12-18T03:00:00Z");
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await takeQuestionQuota(store, 3, now));
    expect(results).toEqual([true, true, true, false]);
  });

  it("한국 날짜가 바뀌면 다시 0부터 센다", async () => {
    const store = fakeStore();
    // 한국 시간 12월 18일 23시 → 12월 19일 0시
    const before = new Date("2026-12-18T14:00:00Z");
    const after = new Date("2026-12-18T15:00:00Z");
    expect(await takeQuestionQuota(store, 1, before)).toBe(true);
    expect(await takeQuestionQuota(store, 1, before)).toBe(false);
    expect(await takeQuestionQuota(store, 1, after)).toBe(true);
    expect(todayInKorea(after)).toBe("2026-12-19");
  });

  it("저장소에는 날짜별 숫자만 남는다 (질문 글은 없음)", async () => {
    const store = fakeStore();
    await takeQuestionQuota(store, 100, new Date("2026-12-18T03:00:00Z"));
    expect([...store.counts.entries()]).toEqual([["2026-12-18", 1]]);
  });
});
