import type { Metadata } from 'next';
import '@fontsource-variable/inter';
import { SmoothScrollProvider } from '@/components/SmoothScrollProvider';
import './globals.css';

export const metadata: Metadata = {
  title: 'Numa - WhatsApp Messaging API',
  description: 'Self-hosted WhatsApp messaging API with webhooks, a dashboard and an MCP server.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SmoothScrollProvider>{children}</SmoothScrollProvider>
      </body>
    </html>
  );
}
