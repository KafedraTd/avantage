import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Avantage CRM",
  description: "Проектная CRM с Kanban-досками для команды",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru" className="h-full antialiased">
      <body className="min-h-full bg-slate-50 font-sans text-slate-950">{children}</body>
    </html>
  );
}
