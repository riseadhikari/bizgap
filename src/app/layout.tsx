import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: 'WhiteSpace — Find what your business is missing',
  description:
    'Turn business data into a living knowledge graph. Discover evidence-backed opportunities hidden between your customers, products, and capabilities.',
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
