import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "照片语义检索",
  description: "用文字或图片检索本地照片库",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
