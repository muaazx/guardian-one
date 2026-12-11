import { Geist, Geist_Mono } from "next/font/google";
import { PROJECT_TAGLINE } from "@/lib/constants";
import { SimulationController } from "@/components/SimulationController";
import "./globals.css";


const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata = {
  title: "GUARDIAN ONE | Crisis Command",
  description: PROJECT_TAGLINE,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <SimulationController />
        {children}
      </body>
    </html>
  );
}
