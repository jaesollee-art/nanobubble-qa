// 질문을 받아 AI에게 묻고, 근거를 검사한 답을 돌려주는 서버 기능입니다.
// 요청: POST /api/ask  { "question": "..." }
// 응답: { "answer": "...", "citations": [...], "found": true/false }
// 질문 글은 어디에도 저장하거나 기록(로그)으로 남기지 않습니다. (PRD 7번)
import { APIConnectionTimeoutError } from "openai";
import { askOpenAI } from "@/lib/ask";
import { docPages } from "@/lib/docs";
import { createSupabaseStore, getDailyLimit, takeQuestionQuota } from "@/lib/usage-limit";
import { checkAnswer } from "@/lib/verify";

const MAX_QUESTION_LENGTH = 500;

/**
 * 오늘 질문 수를 1 올리고, 상한을 넘었으면 안내 응답을, 아니면 null을 돌려줍니다.
 * - Supabase 값이 없을 때: 개발 중(npm run dev)에는 제한 없이 통과, 배포 환경에서는 비용 보호를 위해 막음
 * - Supabase 장애·일시 정지: 숫자를 셀 수 없으므로 막고 "다시 시도" 안내 (제한 없이 열리는 것을 막음)
 */
async function checkDailyLimit(): Promise<Response | null> {
  const store = createSupabaseStore();
  if (!store) {
    if (process.env.NODE_ENV === "production") {
      console.error("하루 질문 수 제한 설정(Supabase 값)이 없습니다.");
      return Response.json({ error: "서비스 설정이 끝나지 않았습니다. 관리자에게 알려 주세요." }, { status: 503 });
    }
    console.warn("Supabase 값이 없어 개발 중에는 하루 질문 수 제한 없이 동작합니다.");
    return null;
  }

  try {
    const allowed = await takeQuestionQuota(store, getDailyLimit());
    return allowed
      ? null
      : Response.json({ error: "오늘 사용량을 초과했습니다.", limitReached: true }, { status: 429 });
  } catch (error) {
    console.error(`하루 질문 수 확인 실패: ${error instanceof Error ? error.message : "알 수 없음"}`);
    return Response.json({ error: "잠시 후 다시 시도해 주세요.", retryable: true }, { status: 503 });
  }
}

export async function POST(request: Request) {
  let question: unknown;
  try {
    ({ question } = await request.json());
  } catch {
    return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  }

  if (typeof question !== "string" || question.trim().length === 0) {
    return Response.json({ error: "질문을 입력해 주세요." }, { status: 400 });
  }
  if (question.length > MAX_QUESTION_LENGTH) {
    return Response.json(
      { error: `질문은 ${MAX_QUESTION_LENGTH}자 이내로 입력해 주세요.` },
      { status: 400 },
    );
  }

  // 하루 질문 수 확인 (PRD 6·7번: 하루 100건 상한)
  const limitResponse = await checkDailyLimit();
  if (limitResponse) return limitResponse;

  try {
    const raw = await askOpenAI(question.trim(), docPages);
    return Response.json(checkAnswer(raw, docPages));
  } catch (error) {
    // AI 서비스가 늦거나(시간 초과) 오류가 나면 "다시 시도" 안내를 돌려줍니다. (PRD 4번 예외 상황)
    // 오류 내용에 질문 글이 섞일 수 있어 오류 종류만 남깁니다.
    const timedOut = error instanceof APIConnectionTimeoutError;
    console.error(`AI 답변 생성 실패: ${timedOut ? "시간 초과" : error instanceof Error ? error.name : "알 수 없음"}`);
    return Response.json(
      { error: "잠시 후 다시 시도해 주세요.", retryable: true },
      { status: timedOut ? 504 : 502 },
    );
  }
}
