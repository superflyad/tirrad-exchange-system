import type { Metadata } from "next";
import Link from "next/link";
import "@/styles/globals.css";

export const metadata: Metadata = {
  title: "TES Dashboard",
  description: "Operator dashboard for Tirrad Exchange System runs",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const isPublic = process.env.NEXT_PUBLIC_TES_PUBLIC_MODE === "1";
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <aside className="sidebar">
            <Link href="/" className="brand"><span>TES</span><small>Exchange Ops</small></Link>
            <nav>
              <Link href="/">Dashboard</Link>
              <Link href="/runs">Runs</Link>
              {!isPublic && <Link href="/workers">Workers</Link>}
              {!isPublic && <Link href="/tournaments">Tournaments</Link>}
              <Link href="/benchmarks">Benchmarks</Link>
              <Link href="/health">Health</Link>
            </nav>
          </aside>
          <main>
            {isPublic && <p role="note">Public demo: runs and their data are shared with every visitor. Use the browser lab for private experiments.</p>}
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
