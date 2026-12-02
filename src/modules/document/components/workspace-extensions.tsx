// Render optional governance, official-case and published-rule sections in Documents.
'use client';

import { Card } from '@/components/ui/data-display';
import type { DocumentWorkspace } from '@/modules/document/schemas/document-validation';
import type {
  DocumentGovernanceRecord,
  DocumentPublishedHouseRule,
} from '@/modules/document/schemas/governance-validation';
import type { OfficialCaseWorkspace } from '@/modules/document/schemas/official-cases-validation';
import {
  DocumentGovernanceWorkspace,
  type GovernanceActions,
  type GovernanceHistory,
  type GovernanceSelection,
} from './governance';
import { OfficialCasesWorkspace } from './official-cases';
import { useDocumentPresentation } from './presentation';
import type { DocumentGovernanceSource } from '@/modules/document/schemas/governance-validation';

type GovernancePanel = {
  records: { total: number; items: DocumentGovernanceRecord[] };
  detail: DocumentGovernanceRecord | null;
  history: GovernanceHistory | null;
  sources: { total: number; items: DocumentGovernanceSource[] };
  decisionSources: DocumentGovernanceSource[];
  selection: GovernanceSelection;
  settings: { expiryRemindersEnabled: boolean };
  canEditSettings?: boolean;
  tenancyEnabled: boolean;
  meetingEnabled: boolean;
  actions?: GovernanceActions;
};

export function DocumentWorkspaceExtensions({
  workspace,
  management,
  baseHref,
  governance,
  officialCases,
  publishedRules,
}: {
  workspace: DocumentWorkspace;
  management: boolean;
  baseHref: string;
  governance?: GovernancePanel;
  officialCases?: OfficialCaseWorkspace | null;
  publishedRules: DocumentPublishedHouseRule[];
}) {
  const { t, date } = useDocumentPresentation();
  return (
    <>
      {governance && management ? (
        <DocumentGovernanceWorkspace
          records={governance.records.items}
          total={governance.records.total}
          detail={governance.detail}
          history={governance.history}
          sources={governance.sources}
          decisionSources={governance.decisionSources}
          selection={governance.selection}
          baseHref={baseHref}
          canManage={workspace.can_manage}
          writable={workspace.writable}
          settings={governance.settings}
          canEditSettings={governance.canEditSettings ?? true}
          tenancyEnabled={governance.tenancyEnabled}
          meetingEnabled={governance.meetingEnabled}
          actions={governance.actions}
        />
      ) : null}
      {officialCases && workspace.can_manage ? (
        <OfficialCasesWorkspace workspace={officialCases} />
      ) : null}
      {publishedRules.length > 0 ? (
        <section
          className="grid gap-space-4"
          aria-labelledby="published-house-rules-title"
        >
          <h2 id="published-house-rules-title" className="text-heading">
            {t('Published house rules')}
          </h2>
          <ul className="grid gap-space-3">
            {publishedRules.map((rule) => (
              <li key={rule.id}>
                <Card
                  title={rule.title}
                  description={t('Source: {title}', {
                    title: rule.sourceTitle,
                  })}
                >
                  <div className="grid gap-space-3">
                    <p className="whitespace-pre-wrap text-body break-words">
                      {rule.text}
                    </p>
                    <p className="text-caption text-ink-muted">
                      {t('Recorded approval {date} · effective {effective}', {
                        date: date(`${rule.approvalDate}T00:00:00+05:30`),
                        effective: date(`${rule.effectiveDate}T00:00:00+05:30`),
                      })}
                    </p>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
