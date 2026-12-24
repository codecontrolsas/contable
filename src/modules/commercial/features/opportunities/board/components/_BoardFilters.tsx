'use client';

import { Plus, Search } from 'lucide-react';

import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/shared/components/ui/toggle-group';
import type { BoardFilter } from '../board-filters';

interface Props {
  filter: BoardFilter;
  onFilterChange: (filter: BoardFilter) => void;
  search: string;
  onSearchChange: (search: string) => void;
  /** Solo con permiso de crear. */
  onCreate?: () => void;
}

export function _BoardFilters({ filter, onFilterChange, search, onSearchChange, onCreate }: Props) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center">
      <div className="relative md:w-72">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Buscar empresa u oportunidad"
          className="pl-8"
          aria-label="Buscar empresa u oportunidad"
        />
      </div>
      <ToggleGroup
        type="single"
        variant="outline"
        value={filter}
        onValueChange={(value) => onFilterChange((value || 'all') as BoardFilter)}
      >
        <ToggleGroupItem value="all">Todas</ToggleGroupItem>
        <ToggleGroupItem value="today">Para hoy</ToggleGroupItem>
        <ToggleGroupItem value="stalled">Trabadas</ToggleGroupItem>
      </ToggleGroup>
      {onCreate && (
        <Button className="md:ml-auto" onClick={onCreate}>
          <Plus className="mr-2 h-4 w-4" />
          Nueva oportunidad
        </Button>
      )}
    </div>
  );
}
