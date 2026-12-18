import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "나노버블 방사성폐기물 처리기술 질의응답",
  description: "회사 자료를 근거로 사업 관련 질문에 답하는 AI 챗봇",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
