'use client';

import { CardDescription, CardTitle } from '@/shared/components/ui/card';
import { _SharePieChart } from '@/shared/components/common/_SharePieChart';
import type { ShareItem } from '@/shared/utils/share';
import { _CollapsibleCard } from './_CollapsibleCard';

interface ShareWidgetProps {
  title: string;
  rangeLabel: string;
  data: ShareItem[];
  entityLabel: string;
  emptyMessage: string;
  defaultOpen?: boolean;
}

export function _ShareWidget({
  title,
  rangeLabel,
  data,
  entityLabel,
  emptyMessage,
  defaultOpen,
}: ShareWidgetProps) {
  return (
    <_CollapsibleCard
      header={
        <>
          <CardTitle className="text-base">{title}</CardTitle>
          <CardDescription>{rangeLabel}, netas de notas de crédito</CardDescription>
        </>
      }
      defaultOpen={defaultOpen}
    >
      <_SharePieChart items={data} entityLabel={entityLabel} emptyMessage={emptyMessage} />
    </_CollapsibleCard>
  );
}
