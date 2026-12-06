// Show the building layout to admins and committee; admins also manage blocks and units here.
import { BulkImportControl } from '@/components/home/bulk-import';
import { ErrorPanel } from '@/components/ui/feedback';
import { Card } from '@/components/ui/record-display';
import { AppError } from '@/core/errors';
import { translateMessage } from '@/core/i18n/messages';
import { getRequestLocale } from '@/core/i18n/request-locale';
import { BuildingLayoutDesigner } from '@/modules/structure/components/building-layout-designer';
import {
  CreateBlockForm,
  CreateUnitForm,
} from '@/modules/structure/components/structure-create-controls';
import { StructureRows } from '@/modules/structure/components/structure-rows';
import { getBuildingLayout } from '@/modules/structure/server/building-layout-operations';
import { getStructure } from '@/modules/structure/server/operations';

export const metadata = {
  title: 'Society Structure | Homeish',
  robots: { index: false, follow: false },
};

export default async function StructurePage({
  searchParams,
}: {
  searchParams: Promise<{ building?: string | string[] }>;
}) {
  const locale = await getRequestLocale();
  const { building } = await searchParams;
  const t = (source: string) => translateMessage(locale, source);
  let view: Awaited<ReturnType<typeof getBuildingLayout>>;
  let structure: Awaited<ReturnType<typeof getStructure>> | null = null;
  try {
    view = await getBuildingLayout(building);
    if (view.isAdmin) structure = await getStructure();
  } catch (error) {
    if (error instanceof AppError && error.code === 'FORBIDDEN') {
      return (
        <ErrorPanel
          message={t('Sign in with an administrator account for this society.')}
          title={t('Structure Access Is Restricted')}
        />
      );
    }
    throw error;
  }

  return (
    <section className="grid gap-space-5">
      <header className="grid gap-space-2">
        <h1 className="text-title font-semibold">{t('Society Structure')}</h1>
        <p className="text-body text-ink-muted">
          {structure
            ? t(
                'Manage blocks and units. Deactivated records remain available in history.',
              )
            : t('See how each building is laid out floor by floor.')}
        </p>
      </header>
      <BuildingLayoutDesigner
        key={view.layout.selected ?? 'none'}
        layout={view.layout}
        canEdit={view.canEdit}
        canOpenUnits={view.isAdmin}
        basePath="/admin/structure"
      />
      {structure ? (
        <>
          <Card title={t('Add a Block')}>
            <CreateBlockForm />
          </Card>
          <Card title={t('Add a Unit')}>
            <CreateUnitForm blocks={structure.blocks} />
          </Card>
          <Card
            title={t('Import Units from CSV')}
            description={t(
              'Preview every row before importing. Maximum file size is 512 KB and 2,000 rows.',
            )}
          >
            <BulkImportControl kind="units" />
          </Card>
          <Card title={t('Current Structure')}>
            <StructureRows blocks={structure.blocks} units={structure.units} />
          </Card>
        </>
      ) : null}
    </section>
  );
}
