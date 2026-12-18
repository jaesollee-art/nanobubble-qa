"use client";

// 질문 입력창과 답·근거 표시 화면입니다. (PLAN 작업 5)
// 새 질문을 하면 이전 답은 지우고 최신 답 하나만 보여 줍니다.
// 자료에서 답을 못 찾으면 답 아래에 다시 묻는 요령을 짧게 안내합니다.
import { useState, type FormEvent, type KeyboardEvent } from "react";
import type { CheckedAnswer } from "@/lib/verify";

type Result = CheckedAnswer & { question: string };

/** 화면에 보여 줄 오류 안내. retryQuestion이 있으면 "다시 묻기" 버튼을 보여 줌 */
type ErrorState = { message: string; retryQuestion?: string };

/** 답을 기다리는 최대 시간 (PRD 4번: 15초 안에 답이 없으면 다시 시도 안내) */
const TIMEOUT_MS = 15_000;
const RETRY_MESSAGE = "잠시 후 다시 시도해 주세요.";
const OFFLINE_MESSAGE = "인터넷 연결이 필요합니다.";

export default function AskForm() {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<ErrorState | null>(null);
  // 하루 사용량을 넘으면 더 이상 질문을 받지 않음 (PRD 4번 예외 상황)
  const [limitReached, setLimitReached] = useState(false);

  async function ask(text: string) {
    const q = text.trim();
    if (!q || loading || limitReached) return;

    // 이전 답은 지우고 새 답만 보여 줌
    setResult(null);
    setError(null);

    // 인터넷이 끊겨 있으면 보내지 않고 바로 안내
    if (!navigator.onLine) {
      setError({ message: OFFLINE_MESSAGE, retryQuestion: q });
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.limitReached) setLimitReached(true);
        // 서버가 "다시 시도할 수 있음"이라고 한 오류(또는 중간 연결 오류)에만 다시 묻기 버튼을 보여 줌
        const retryable = data.retryable === true || res.status === 502 || res.status === 504;
        setError({ message: data.error ?? RETRY_MESSAGE, retryQuestion: retryable ? q : undefined });
        return;
      }
      setResult({ ...(data as CheckedAnswer), question: q });
      setQuestion("");
    } catch {
      // 15초 시간 초과, 또는 보내는 도중 인터넷이 끊긴 경우
      setError({ message: navigator.onLine ? RETRY_MESSAGE : OFFLINE_MESSAGE, retryQuestion: q });
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    ask(question);
  }

  // Enter로 질문, Shift+Enter로 줄바꿈 (한글 입력 중에는 무시)
  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      ask(question);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={handleSubmit} className="flex flex-col gap-2">
        <label htmlFor="question" className="text-sm font-medium">
          질문
        </label>
        <textarea
          id="question"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={limitReached}
          rows={3}
          maxLength={500}
          placeholder="예: 감용률이 얼마인가요?"
          className="w-full resize-none rounded-lg border border-zinc-300 bg-white p-3 disabled:cursor-not-allowed disabled:bg-zinc-100 text-base text-zinc-900 outline-none focus:border-blue-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
        />
        <p className="text-sm text-red-700 dark:text-red-400">비공개 정보는 입력하지 마세요.</p>
        <button
          type="submit"
          disabled={loading || limitReached || question.trim().length === 0}
          className="h-12 rounded-lg bg-blue-700 text-base font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-zinc-400"
        >
          {loading ? "답을 찾는 중…" : "질문하기"}
        </button>
      </form>

      <section aria-live="polite" className="flex flex-col gap-4">
        {loading && <p className="text-zinc-600 dark:text-zinc-400">자료에서 답을 찾고 있습니다…</p>}

        {error && (
          <div className="flex flex-col gap-3 rounded-lg bg-red-50 p-4 text-red-800 dark:bg-red-950 dark:text-red-200">
            <p>{error.message}</p>
            {error.retryQuestion && (
              <button
                type="button"
                onClick={() => ask(error.retryQuestion!)}
                className="h-11 rounded-lg border border-red-300 bg-white font-semibold text-red-800 hover:bg-red-100 dark:border-red-800 dark:bg-red-900 dark:text-red-100"
              >
                다시 묻기
              </button>
            )}
          </div>
        )}

        {result && (
          <>
            <p className="text-sm text-zinc-500 [overflow-wrap:anywhere] dark:text-zinc-400">
              질문: {result.question}
            </p>
            <div className="rounded-lg bg-zinc-100 p-4 text-lg leading-relaxed [overflow-wrap:anywhere] dark:bg-zinc-900">
              {result.answer}
            </div>

            {/* 자료에서 답을 못 찾았을 때, 답 상자 밖에 다음에 할 일을 짧게 안내 (답 문구 자체는 그대로 둠) */}
            {!result.found && (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                회사 자료에 없는 내용이거나 질문이 너무 넓을 수 있습니다. 항목 이름이나 수치를 넣어 다시
                물어보세요. (예: &ldquo;Co-60 제거율은?&rdquo;)
              </p>
            )}

            {result.citations.length > 0 && (
              <div className="flex flex-col gap-3">
                <h2 className="text-sm font-semibold">근거</h2>
                <ol className="flex flex-col gap-3">
                  {result.citations.map((c, i) => (
                    <li key={i} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                      <p className="text-sm font-semibold text-blue-800 [overflow-wrap:anywhere] dark:text-blue-300">
                        [{c.document}, {c.page}쪽]
                      </p>
                      <blockquote className="mt-1 border-l-4 border-zinc-300 pl-3 text-sm text-zinc-700 [overflow-wrap:anywhere] dark:border-zinc-700 dark:text-zinc-300">
                        {c.quote}
                      </blockquote>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
