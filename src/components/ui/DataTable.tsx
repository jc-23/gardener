import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import type { SortState } from "@/lib/tableSort";

/**
 * Building blocks of the sortable tables (plants, seeds), so both look the same.
 * The table fills the space its page leaves it and scrolls on its own, both ways: down with the
 * header sticking, sideways when narrow (1024 px with the sidebar, long French headers).
 */
export function DataTable({ testId, children }: { testId?: string; children: ReactNode }) {
  return (
    <div data-testid={testId} className="min-h-0 flex-1 overflow-auto rounded-xl border border-gray-200 bg-white shadow-xs dark:border-white/10 dark:bg-gray-900">
      <table className="w-full text-left text-sm">{children}</table>
    </div>
  );
}

export interface SortColumn<K extends string> {
  key: K;
  /** Already translated. */
  label: string;
  numeric?: boolean;
}

/** The header row: every column sorts, a second click reverses. `trailing` adds cells after the columns. */
export function SortableHead<K extends string>({ columns, sort, onSort, trailing }: {
  columns: SortColumn<K>[];
  sort: SortState<K>;
  onSort: (key: K) => void;
  trailing?: ReactNode;
}) {
  return (
    // Sticky: opaque background, and the bottom line as an inset shadow, since a collapsed
    // table border does not travel with a sticky header.
    <thead className="sticky top-0 z-10 bg-gray-50 text-xs font-medium text-gray-600 shadow-[inset_0_-1px_0_theme(colors.gray.200)] dark:bg-gray-800 dark:text-gray-400 dark:shadow-[inset_0_-1px_0_rgb(255_255_255/0.1)]">
      <tr>
        {columns.map(({ key, label, numeric }) => {
          const active = sort.key === key;
          const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
          return (
            <th
              key={key}
              scope="col"
              aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
              className={`px-3 py-2 ${numeric ? "text-right" : ""}`}
            >
              <button
                type="button"
                onClick={() => onSort(key)}
                className={`inline-flex items-center gap-1 rounded-sm hover:text-gray-900 dark:hover:text-gray-100 ${active ? "text-gray-900 dark:text-gray-100" : ""}`}
              >
                {label}
                <Icon size={14} aria-hidden="true" className={active ? "" : "opacity-40"} />
              </button>
            </th>
          );
        })}
        {trailing}
      </tr>
    </thead>
  );
}

export function DataBody({ children }: { children: ReactNode }) {
  return <tbody className="divide-y divide-gray-100 dark:divide-white/5">{children}</tbody>;
}

/** A closing row (e.g. a sum) that stays at the bottom edge while the table scrolls, like the header at the top. */
export function DataFoot({ children }: { children: ReactNode }) {
  return (
    <tfoot className="sticky bottom-0 z-10 bg-gray-50 font-medium text-gray-900 shadow-[inset_0_1px_0_theme(colors.gray.200)] dark:bg-gray-800 dark:text-gray-100 dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.1)]">
      <tr>{children}</tr>
    </tfoot>
  );
}

/** The whole row opens its item; the name cell carries the button for keyboard and screen readers. */
export function DataRow({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return <tr onClick={onClick} className="cursor-pointer hover:bg-gray-50/80 dark:hover:bg-white/5">{children}</tr>;
}

export function Td({ numeric, className = "", children }: { numeric?: boolean; className?: string; children?: ReactNode }) {
  return <td className={`px-3 py-2 ${numeric ? "text-right tabular-nums " : ""}text-gray-700 dark:text-gray-300 ${className}`}>{children}</td>;
}

/** First cell: icon tile, the name as the row's button, then badges. */
export function NameCell({ icon, label, onOpen, children }: { icon: ReactNode; label: ReactNode; onOpen: () => void; children?: ReactNode }) {
  return (
    <td className="px-3 py-2">
      <span className="flex items-center gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-gray-50 dark:bg-white/5" aria-hidden="true">
          {icon}
        </span>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onOpen(); }}
          className="text-left font-semibold text-gray-900 hover:underline dark:text-gray-100"
        >
          {label}
        </button>
        {children}
      </span>
    </td>
  );
}
