import "@fontsource-variable/source-sans-3";
import "@fontsource-variable/source-serif-4";
import "./globals.css";
export const metadata = { title: "Fieldnote | Discover ideas" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('fieldnote.theme')||'system';document.documentElement.dataset.theme=t==='system'?matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light':t}catch{}",
          }}
        />
        {children}
      </body>
    </html>
  );
}
