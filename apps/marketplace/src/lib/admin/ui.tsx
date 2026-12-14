import type { StatusFilter } from "./list";
export function Toolbar({
  search,
  setSearch,
  status,
  setStatus,
  onApply,
}: {
  search: string;
  setSearch: (v: string) => void;
  status: StatusFilter;
  setStatus: (v: StatusFilter) => void;
  onApply: () => void;
}) {
  return (
    <form
      className="flex flex-wrap gap-2 mb-3"
      onSubmit={(e) => {
        e.preventDefault();
        onApply();
      }}
    >
      <input
        type="text"
        maxLength={100}
        placeholder="Search (company, store, slug…)"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="px-3 py-2 text-sm border border-border rounded bg-background flex-1 min-w-[200px]"
      />
      <select
        value={status}
        onChange={(e) => setStatus(e.target.value as StatusFilter)}
        className="px-3 py-2 text-sm border border-border rounded bg-background"
      >
        <option value="">All statuses</option>
        <option value="draft">Draft</option>
        <option value="active">Active</option>
        <option value="inactive">Inactive</option>
        <option value="archived">Archived</option>
      </select>
      <button
        type="submit"
        className="px-3 py-2 text-sm rounded bg-foreground text-background hover:opacity-90"
      >
        Apply
      </button>
    </form>
  );
}

export function Pager({
  canBack,
  hasMore,
  onBack,
  onNext,
}: {
  canBack: boolean;
  hasMore: boolean;
  onBack: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex justify-end gap-2 mt-3">
      <button
        onClick={onBack}
        disabled={!canBack}
        className="px-3 py-1.5 text-sm rounded border border-border disabled:opacity-40"
      >
        Previous
      </button>
      <button
        onClick={onNext}
        disabled={!hasMore}
        className="px-3 py-1.5 text-sm rounded border border-border disabled:opacity-40"
      >
        Next
      </button>
    </div>
  );
}

export function StatusPill({ value }: { value: string }) {
  return (
    <span className="inline-flex items-center rounded px-2 py-0.5 text-xs font-medium bg-muted text-muted-foreground border border-border">
      {value}
    </span>
  );
}
