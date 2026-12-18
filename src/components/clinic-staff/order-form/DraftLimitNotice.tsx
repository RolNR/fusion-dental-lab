'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Icons } from '@/components/ui/Icons';

/** Warns, before the doctor starts filling, that there is no room for another draft */
export function DraftLimitNotice() {
  const [maxDrafts, setMaxDrafts] = useState<number | null>(null);

  useEffect(() => {
    fetch('/api/doctor/orders?status=DRAFT&limit=1')
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data && data.pagination.totalCount >= data.maxDrafts) {
          setMaxDrafts(data.maxDrafts);
        }
      })
      .catch((error) => console.error('Error checking draft limit:', error));
  }, []);

  if (maxDrafts === null) return null;

  return (
    <div className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning/10 p-4 text-sm text-foreground">
      <Icons.alertTriangle className="h-5 w-5 shrink-0 text-warning" />
      <p>
        Ya tienes {maxDrafts} borradores, el máximo. Puedes llenar y enviar esta orden al
        laboratorio, pero para guardarla como borrador primero{' '}
        <Link
          href="/doctor/orders"
          target="_blank"
          className="font-semibold text-primary underline"
        >
          abre uno y elimínalo (se abre en otra pestaña)
        </Link>
        .
      </p>
    </div>
  );
}
