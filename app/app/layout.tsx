import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Geist_Mono, Inter } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";

// The app's font: Inter, the variable version (every weight in one file, so 550 is a real weight). Free (SIL Open Font
// Licence). next/font downloads it at build time and the app serves it itself, so pages make no call to Google.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Mud",
  description: "Review, edit and export outbound campaigns",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // The theme picked in the account menu. Light until someone picks; "system" lets the OS decide.
  const theme = (await cookies()).get("theme")?.value;
  return (
    <html
      lang="en"
      data-theme={theme === "system" ? undefined : theme === "dark" ? "dark" : "light"}
      className={`${inter.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <Toaster position="bottom-right" closeButton />
      </body>
    </html>
  );
}
