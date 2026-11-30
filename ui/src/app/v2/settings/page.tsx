'use client';

/**
 * V2 Settings page.
 *
 * Route: /v2/settings (deep-linkable via ?section=<id>)
 * Design target: redesign/mockups/v2-settings.html (desktop)
 *                redesign/mockups/v2-mobile-settings.html (mobile)
 *
 * ──────────────────────────────────────────────────────────────────────────
 * DATA STATUS
 * ──────────────────────────────────────────────────────────────────────────
 *
 * Profile:        GET / PATCH /api/user/settings (live).
 * Notifications:  PATCH /api/user/settings (live).
 * Integrations:   GET /api/connections, POST /api/connections, DELETE
 *                 /api/connections?connectionId= (live).
 * Calendar:       GET /api/calendar, POST /api/calendar (connect/sync),
 *                 DELETE /api/calendar?accountId=,
 *                 POST /api/calendar/schedule (live).
 * API keys:       GET /api/apikeys, POST /api/apikeys,
 *                 DELETE /api/apikeys/[id] (live).
 * API docs:       Swagger UI against GET /api/docs/openapi (live).
 * API costs:      GET /api/admin/usage (live; admin-only — non-admins
 *                 see an access-required notice).
 * MCP:            GET/POST /api/apikeys, DELETE /api/apikeys/[id] for
 *                 hosted-server keys (live). V1's local MCP server
 *                 registry (/api/mcp CRUD) is not ported — see
 *                 McpSection header comment.
 * Billing:        GET /api/billing/state (live), POST /api/billing/checkout,
 *                 POST /api/billing/portal (live; admin-gated actions).
 * Team:           GET /api/team/members, POST/DELETE /api/team/invitations
 *                 (live).
 * Feature flags:  GET / PATCH /api/org/flags (live; admins manage,
 *                 others read-only).
 * Webhooks:       GET/POST /api/webhooks-admin, PATCH/DELETE
 *                 /api/webhooks-admin/[id], GET .../secret, POST .../test
 *                 (live; ADMIN+ only). Also carries the /api/v1 REST
 *                 reference — see RestApiReference.
 * Privacy & data: GET /api/account/export, POST /api/account/delete,
 *                 GET/PATCH /api/org/retention, GET /api/org,
 *                 POST /api/org/delete (owner) (live).
 * Audit log:      GET /api/org/audit-log (live; ADMIN+ only).
 * ──────────────────────────────────────────────────────────────────────────
 */

import { isLocal } from '@/lib/local';
import { LocalSettings } from '@/local/LocalSettings';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { PageShell } from '@/components/v2/page-shell';
import { PageSkeleton } from '@/components/v2/loading-skeletons';
import { useV2UserContext } from '@/components/v2/UserContext';
import {
  SettingsNav,
  ProfileSection,
  NotificationsSection,
  IntegrationsSection,
  CalendarSection,
  BillingSection,
  TeamSection,
  FeatureFlagsSection,
  ApiSection,
  ApiDocsSection,
  ApiCostsSection,
  McpSection,
  VocabularySection,
  WebhooksSection,
  PrivacySection,
  AuditLogSection,
  type SettingsSection,
} from '@/components/v2/settings';

const SECTION_TITLES: Record<SettingsSection, string> = {
  profile: 'Profile',
  notifications: 'Notifications',
  integrations: 'Integrations',
  calendar: 'Calendar',
  api: 'API key',
  apiDocs: 'API documentation',
  apiCosts: 'API usage & costs',
  webhooks: 'Webhooks & REST API',
  mcp: 'MCP server',
  billing: 'Billing',
  team: 'Team',
  featureFlags: 'Feature switches',
  vocabulary: 'Custom vocabulary',
  privacy: 'Privacy & data',
  auditLog: 'Audit log',
};

const VALID_SECTIONS = Object.keys(SECTION_TITLES) as SettingsSection[];

function ActiveSection({ section, endpointId }: { section: SettingsSection; endpointId: string | null }) {
  switch (section) {
    case 'profile':
      return <ProfileSection />;
    case 'notifications':
      return <NotificationsSection />;
    case 'integrations':
      return <IntegrationsSection />;
    case 'calendar':
      return <CalendarSection />;
    case 'billing':
      return <BillingSection />;
    case 'team':
      return <TeamSection />;
    case 'featureFlags':
      return <FeatureFlagsSection />;
    case 'vocabulary':
      return <VocabularySection />;
    case 'webhooks':
      return <WebhooksSection focusEndpointId={endpointId} />;
    case 'api':
      return <ApiSection />;
    case 'apiDocs':
      return <ApiDocsSection />;
    case 'apiCosts':
      return <ApiCostsSection />;
    case 'mcp':
      return <McpSection />;
    case 'privacy':
      return <PrivacySection />;
    case 'auditLog':
      return <AuditLogSection />;
  }
}

export default function SettingsPage() {
  const { name, email, isLoaded } = useV2UserContext();
  const searchParams = useSearchParams();
  const [activeSection, setActiveSection] = useState<SettingsSection>('profile');

  // Deep-link support: /v2/settings?section=mcp opens that tab directly
  // (used by the onboarding checklist and calendar OAuth returnUrl).
  useEffect(() => {
    const requested = searchParams.get('section');
    if (requested && (VALID_SECTIONS as string[]).includes(requested)) {
      setActiveSection(requested as SettingsSection);
    }
  }, [searchParams]);

  if (!isLoaded) {
    return (
      <PageShell
        user={{ name: '', email: '', onSettings: () => {} }}
        eyebrow="Settings"
        title="Loading…"
      >
        <PageSkeleton />
      </PageShell>
    );
  }

  return (
    <PageShell
      user={{
        name,
        email,
        onSettings: () => setActiveSection('profile'),
      }}
      eyebrow="Settings"
      title={isLocal() ? 'Settings' : `${SECTION_TITLES[activeSection]} settings`}
    >
      <div className="pb-24">
        {/* Layout: sidebar nav (desktop) + content, tabs on mobile */}
        {isLocal() ? <LocalSettings /> : <div className="flex flex-col md:flex-row gap-8">
          <SettingsNav active={activeSection} onChange={setActiveSection} />

          <div className="flex-1 min-w-0">
            <ActiveSection section={activeSection} endpointId={searchParams.get('endpoint')} />
          </div>
        </div>}
      </div>
    </PageShell>
  );
}
