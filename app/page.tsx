// 첫 화면: 제목과 질문·답 화면을 보여 줍니다.
import AskForm from "./ask-form";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <p className="text-sm text-zinc-500 dark:text-zinc-400">사업 설명 도우미</p>
        <h1 className="text-2xl font-bold leading-snug">나노버블 방사성폐기물 처리기술 질의응답</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          회사 자료에 있는 내용만으로 답하고, 근거 문서와 쪽 번호를 함께 보여 드립니다.
        </p>
      </header>
      <AskForm />
    </main>
  );
}
