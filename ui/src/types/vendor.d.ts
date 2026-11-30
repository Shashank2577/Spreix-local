// Ambient declarations for untyped third-party modules used by the app.
// Keep these minimal — they only cover what the code actually uses.

// Swagger UI loaded from CDN at runtime (see settings/api-docs). Declared once
// here — duplicate per-file `declare global`s conflict with each other.
interface Window {
  SwaggerUIBundle?: {
    (config: Record<string, unknown>): void;
    presets: { apis: unknown };
    SwaggerUIStandalonePreset?: unknown;
  };
}

declare module 'html-to-docx' {
  // Returns a Node Buffer (the library's own README shows Buffer usage).
  function htmlToDocx(
    html: string | HTMLElement,
    options?: Record<string, unknown>
  ): Promise<Buffer>;
  export default htmlToDocx;
}

declare module 'react-cytoscapejs' {
  import type * as React from 'react';
  import type cytoscape from 'cytoscape';

  export interface ReactCytoscapeProps {
    elements?: React.ReactNode | cytoscape.ElementDefinition[];
    style?: React.CSSProperties;
    layout?: cytoscape.LayoutOptions;
    stylesheet?: cytoscape.StylesheetJson;
    cy?: (cy: cytoscape.Core) => void;
    [key: string]: unknown;
  }

  const CytoscapeComponent: React.FC<ReactCytoscapeProps>;
  export default CytoscapeComponent;
}

declare module 'cytoscape-cose-bilkent' {
  const coseBilkent: unknown; // a cytoscape layout extension — registered via cytoscape.use()
  export default coseBilkent;
}
