'use client';

import { useEffect, useRef } from 'react';
import 'swagger-ui-dist/swagger-ui.css';
import { openApiSpec } from '@/lib/openapi';

export function ApiExplorer() {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    void import('swagger-ui-dist/swagger-ui-es-bundle.js').then(({ default: SwaggerUIBundle }) => {
      if (cancelled || !container.current) return;
      SwaggerUIBundle({ spec: openApiSpec, domNode: container.current, defaultModelsExpandDepth: -1 });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <p style={{ margin: '0 0 16px', fontSize: 14, color: 'var(--mute)' }}>
        Click <strong>Authorize</strong> and paste an API key to try requests here. They are real:
        sending a message delivers it on WhatsApp.
      </p>
      <div ref={container} style={{ background: '#fff', borderRadius: 10, padding: '1px 0 20px' }} />
    </>
  );
}
