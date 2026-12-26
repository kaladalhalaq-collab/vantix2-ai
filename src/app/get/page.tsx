"use client";
import { InstallButton, useInstall } from "@/components/Install";
import { useT } from "@/components/i18n";
import { Mark, Word } from "@/components/ui";
export default function Get() {
  const { t } = useT(), i = useInstall();
  return <main className="stars mx-auto flex min-h-[100dvh] max-w-md flex-col items-center justify-center gap-6 px-6 text-center"><Mark size={120} id="get" /><Word className="text-[32px]" /><p className="max-w-xs text-[15px] leading-7 text-[#c4c8d1]">{i.done ? t("التطبيق عندك. افتحه من شاشتك الرئيسية.", "It's installed. Open it from your home screen.") : t("محادثة وبرمجة بالذكاء الاصطناعي، على شاشتك وبملء الشاشة.", "Chat and build with Claude, full screen from your home screen.")}</p>{!i.done && <InstallButton className="btn-red w-full max-w-xs" />}<a className="flex min-h-[44px] items-center text-[14px] font-semibold text-muted" href="/">{t("كمّل بالمتصفح", "Continue in the browser")}</a></main>;
}
