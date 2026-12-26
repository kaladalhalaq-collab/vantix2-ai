import type { Metadata, Viewport } from "next";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource/ibm-plex-sans-arabic/arabic-400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-500.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-600.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-700.css";
import { cookies } from "next/headers";
import { I18n, type Lang } from "@/components/i18n";
import { CAPTURE } from "@/lib/install-script";
import { UiProvider } from "@/components/ui";
import "./globals.css";
export const metadata: Metadata = { title: { default: "VANTIX AI", template: "%s | VANTIX AI" }, description: "Chat with AI models and build real software from one place.", applicationName: "VANTIX AI", appleWebApp: { capable: true, title: "VANTIX AI", statusBarStyle: "black-translucent" }, robots: { index: false } };
export const viewport: Viewport = { themeColor: "#040507", colorScheme: "dark", width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content" };
export default async function Root({ children }: { children: React.ReactNode }) {
  const lang: Lang = (await cookies()).get("nx_lang")?.value === "en" ? "en" : "ar";
  return <html lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}><body><script dangerouslySetInnerHTML={{ __html: CAPTURE }} /><I18n lang={lang}><UiProvider>{children}</UiProvider></I18n></body></html>;
}
