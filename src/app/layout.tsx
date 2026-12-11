import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { PROJECT_TAGLINE } from "@/lib/constants";
import { SimulationController } from "@/components/SimulationController";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"] });

export const metadata = {
    title: "Guardian One | Emergency Response",
    description: PROJECT_TAGLINE,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en">
            <body className={`${inter.variable} ${jakarta.variable} antialiased`}>
                <SimulationController />
                {children}
            </body>
        </html>
    );
}
