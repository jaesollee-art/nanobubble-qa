// 하루 질문 수를 세고, 상한을 넘었는지 판단하는 기능입니다. (PLAN 작업 7, PRD 6·7번)
// - Supabase 데이터베이스에는 "날짜별 질문 수" 숫자만 저장합니다. 질문 글은 저장하지 않습니다.
// - 날짜는 한국 시간 기준이며, 날짜가 바뀌면 새 줄에서 0부터 다시 셉니다.
// - 숫자를 세는 표와 기능은 supabase/migrations/ 폴더에 있습니다.

/** 하루 질문 수 상한. 시험할 때는 환경 변수 DAILY_QUESTION_LIMIT로 낮출 수 있음 (예: 3) */
export function getDailyLimit(): number {
  const value = Number(process.env.DAILY_QUESTION_LIMIT);
  return Number.isInteger(value) && value > 0 ? value : 100;
}

/** 숫자를 세는 저장소가 해 줘야 하는 일 (Supabase, 또는 시험용 가짜 저장소) */
export type CounterStore = {
  /** 그 날짜의 숫자를 1 올리고 올린 뒤의 값을 돌려줌 (처음이면 1) */
  increment(day: string): Promise<number>;
};

/** 한국 시간 기준 오늘 날짜 (예: "2026-12-18") */
export function todayInKorea(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(now);
}

/**
 * 오늘 질문 수를 1 올리고, 상한 안이면 true를 돌려줍니다.
 * 상한을 넘으면 false (이 질문은 AI에게 보내지 않음).
 */
export async function takeQuestionQuota(
  store: CounterStore,
  limit: number,
  now: Date = new Date(),
): Promise<boolean> {
  const count = await store.increment(todayInKorea(now));
  return count <= limit;
}

/** 숫자 세기를 기다리는 최대 시간 (밀리초). 늦으면 실패로 보고 "다시 시도" 안내 */
const SUPABASE_TIMEOUT_MS = 3_000;

/**
 * .env(또는 Vercel 환경 변수)의 SUPABASE_URL, SUPABASE_SECRET_KEY로 저장소를 만듭니다. 값이 없으면 null.
 * 비밀 키는 서버에서만 쓰고 브라우저로 보내지 않습니다.
 */
export function createSupabaseStore(): CounterStore | null {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return null;

  return {
    async increment(day) {
      const res = await fetch(`${url}/rest/v1/rpc/increment_question_count`, {
        method: "POST",
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_day: day }),
        signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`Supabase 응답 오류 (${res.status})`);
      const count = await res.json();
      if (typeof count !== "number") throw new Error("Supabase 응답 형식 오류");
      return count;
    },
  };
}
