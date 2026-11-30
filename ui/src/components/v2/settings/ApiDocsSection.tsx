'use client';

/**
 * V2 Settings — API docs section.
 *
 * Ports V1 /dashboard/settings/api-docs: loads Swagger UI from CDN against
 * the auto-generated OpenAPI spec at /api/docs/openapi.
 */

import { useEffect, useRef } from 'react';
import { BookOpen, Code } from 'lucide-react';
import { Button } from '@/components/ui/v2/button';

// Window.SwaggerUIBundle is declared globally in src/types/vendor.d.ts.

const SWAGGER_VERSION = '5.11.0';

export function ApiDocsSection() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let link: HTMLLinkElement | null = null;
    let script: HTMLScriptElement | null = null;

    const loadSwaggerUI = () => {
      link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `https://cdn.jsdelivr.net/npm/swagger-ui-dist@${SWAGGER_VERSION}/swagger-ui.css`;
      document.head.appendChild(link);

      script = document.createElement('script');
      script.src = `https://cdn.jsdelivr.net/npm/swagger-ui-dist@${SWAGGER_VERSION}/swagger-ui-bundle.js`;
      script.async = true;
      script.onload = () => {
        if (containerRef.current && window.SwaggerUIBundle) {
          window.SwaggerUIBundle({
            url: '/api/docs/openapi',
            dom_id: '#v2-swagger-ui',
            deepLinking: true,
            presets: [window.SwaggerUIBundle.presets.apis],
            layout: 'BaseLayout',
            defaultModelsExpandDepth: 1,
            defaultModelExpandDepth: 1,
            docExpansion: 'list',
            filter: true,
            tryItOutEnabled: true,
          });
        }
      };
      document.body.appendChild(script);
    };

    loadSwaggerUI();

    return () => {
      link?.remove();
      script?.remove();
    };
  }, []);

  return (
    <section aria-labelledby="api-docs-heading" className="max-w-3xl">
      <h2
        id="api-docs-heading"
        className="text-base font-semibold text-[var(--ink-1)] mb-1"
      >
        API Documentation
      </h2>
      <p className="text-sm text-[var(--ink-3)] mb-5">
        Auto-generated REST API reference for the Spreix platform. Explore
        endpoints, test requests, and view response schemas.
      </p>

      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild className="gap-1.5">
            <a href="/api/docs/openapi" target="_blank" rel="noopener noreferrer">
              <Code className="h-3 w-3" />
              OpenAPI JSON
            </a>
          </Button>
        </div>

        {/* Swagger UI renders its own light background; wrap it in a card. */}
        <div className="overflow-hidden rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--surface-1)]">
          <div ref={containerRef} id="v2-swagger-ui" />
        </div>

        <p className="flex items-start gap-1.5 text-[11px] text-[var(--ink-4)]">
          <BookOpen className="mt-0.5 h-3 w-3 shrink-0" />
          This documentation is auto-generated from the API code. The spec is
          served live from /api/docs/openapi, so it always matches the deployed
          routes.
        </p>
      </div>
    </section>
  );
}
