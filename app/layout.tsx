import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OutreachPersonal",
  description: "Agente de prospección B2B personal por correo",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className="dark">
      <body className="min-h-screen bg-background text-zinc-200 antialiased">
        {children}
      </body>
    </html>
  );
}
