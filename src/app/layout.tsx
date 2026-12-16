import type { Metadata } from "next";
import "@fontsource/inter/400.css";
import "@fontsource/inter/600.css";
import "@fontsource/barlow-semi-condensed/600.css";
import "./globals.css";
import "./rounds.css";
import AuthProvider from "@/components/AuthProvider";
import { RoundsNav } from "@/components/RoundsNav";

export const metadata: Metadata = { title: "LegalMetrics · Rounds", description: "Package inspection and field visits for Legal Metrology officers." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
 return <html lang="en-IN"><body><AuthProvider><RoundsNav/>{children}</AuthProvider></body></html>;
}
