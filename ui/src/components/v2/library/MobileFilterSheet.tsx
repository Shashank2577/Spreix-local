'use client';

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/v2/sheet';
import { FilterPanel } from './FilterPanel';
import type { FilterState } from './FilterPanel';

interface MobileFilterSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: FilterState;
  onChange: (next: Partial<FilterState>) => void;
  onReset: () => void;
}

export function MobileFilterSheet({
  open,
  onOpenChange,
  filters,
  onChange,
  onReset,
}: MobileFilterSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="h-[80dvh] overflow-y-auto rounded-t-[var(--r-xl)]">
        <SheetHeader className="mb-4">
          <SheetTitle className="text-[16px]">Filters</SheetTitle>
        </SheetHeader>
        <FilterPanel
          filters={filters}
          onChange={(next) => {
            onChange(next);
          }}
          onReset={() => {
            onReset();
            onOpenChange(false);
          }}
          // No border/bg — the sheet provides it
          className="border-none bg-transparent p-0"
        />
      </SheetContent>
    </Sheet>
  );
}
