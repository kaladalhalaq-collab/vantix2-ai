import type { MetadataRoute } from "next";
const icon = [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }];
export default (): MetadataRoute.Manifest => ({ id: "/", name: "VANTIX AI", short_name: "VANTIX AI", description: "محادثة وبرمجة بالذكاء الاصطناعي", lang: "ar", dir: "auto", start_url: "/", scope: "/", display: "standalone", orientation: "any", background_color: "#040507", theme_color: "#040507", categories: ["productivity", "developer"],
  icons: [...icon, { src: "/icon-512.png", sizes: "512x512", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }],
  shortcuts: [{ name: "المحادثة", url: "/chat", icons: icon }, { name: "الاستوديو", url: "/studio", icons: icon }, { name: "مشاريعي", url: "/projects", icons: icon }] });
