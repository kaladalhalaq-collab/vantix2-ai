"use client";
import Link from "next/link";
import { useT } from "@/components/i18n";
import { Empty, Mark } from "@/components/ui";
export default function NotFound() { const { t } = useT(); return <div className="pt-20"><Empty icon={<Mark size={64} />} title={t("الصفحة مش موجودة", "Page not found")} action={<Link className="btn-red" href="/">{t("ارجع للرئيسية", "Go home")}</Link>} /></div>; }
