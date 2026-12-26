import { mdiArrowDown, mdiArrowUp, mdiChevronLeft, mdiChevronRight } from "@mdi/js";
import { useEffect, useId, useState } from "preact/hooks";
import { byText, fold } from "../../domain/text";
import { Icon } from "./icon";

export interface Column<T> {
  key: keyof T & string;
  label: string;
  isSortable?: boolean;
  /** Give long text room to wrap. */
  isWide?: boolean;
}

/** Every value must be text or a number. Text is always shown as text, never as HTML. */
type TableRow<T> = { [K in keyof T]: string | number };

const PAGE_SIZES = [8, 25, 50, 100];

export function DataTable<T extends TableRow<T> & { id: number }>({
  label,
  columns,
  rows,
  search = "",
  pageSize = 25,
  emptyText = "No rows match.",
  isPreview = false,
  selectedId,
  onSelect,
}: {
  label: string;
  columns: Column<T>[];
  rows: T[];
  search?: string;
  pageSize?: number;
  emptyText?: string;
  /** Shows a few rows without sorting or page controls. */
  isPreview?: boolean;
  selectedId?: number | null;
  /** Adds a column of radio buttons for choosing one row. */
  onSelect?: (id: number) => void;
}) {
  const name = useId();
  const [size, setSize] = useState(pageSize);
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<{ key: keyof T & string; isDescending: boolean } | null>(null);
  // A new search starts at the first page.
  useEffect(() => setPage(0), [search]);

  const wanted = fold(search.trim());
  const matches = rows.filter(
    (row) => !wanted || columns.some(({ key }) => fold(String(row[key])).includes(wanted)),
  );
  if (sort) {
    const direction = sort.isDescending ? -1 : 1;
    matches.sort((a, b) => direction * byText(String(a[sort.key]), String(b[sort.key])));
  }

  const lastPage = Math.max(0, Math.ceil(matches.length / size) - 1);
  const current = Math.min(page, lastPage);
  const first = current * size;
  const shown = matches.slice(first, first + size);

  const sortBy = (key: keyof T & string) => {
    setSort({ key, isDescending: sort?.key === key && !sort.isDescending });
    setPage(0);
  };

  return (
    <div class="data-table">
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: Lets a keyboard scroll a wide table. */}
      <section class="table-scroll" tabIndex={0} aria-label={label}>
        <table>
          <thead>
            <tr>
              {onSelect && (
                <th scope="col" class="select-cell">
                  <span class="visually-hidden">Select</span>
                </th>
              )}
              {columns.map((column) => {
                const isSorted = sort?.key === column.key;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    class={column.isWide ? "wide-cell" : undefined}
                    aria-sort={
                      isSorted ? (sort.isDescending ? "descending" : "ascending") : undefined
                    }
                  >
                    {column.isSortable && !isPreview ? (
                      <button type="button" class="sort-button" onClick={() => sortBy(column.key)}>
                        {column.label}
                        <Icon
                          path={isSorted && sort.isDescending ? mdiArrowDown : mdiArrowUp}
                          size={14}
                          class={isSorted ? "" : "faint"}
                        />
                      </button>
                    ) : (
                      column.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.id} class={row.id === selectedId ? "selected" : undefined}>
                {onSelect && (
                  <td class="select-cell">
                    <input
                      type="radio"
                      name={name}
                      aria-label={`Select ${row[columns[0]?.key ?? "id"]}`}
                      checked={row.id === selectedId}
                      onChange={() => onSelect(row.id)}
                    />
                  </td>
                )}
                {columns.map(({ key }) => (
                  <td key={key}>{row[key]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p class="table-empty">{emptyText}</p>}
      </section>
      {!isPreview && (
        <div class="table-footer">
          <label>
            Rows per page
            <select value={size} onChange={(event) => setSize(Number(event.currentTarget.value))}>
              {[...new Set([pageSize, ...PAGE_SIZES])]
                .sort((a, b) => a - b)
                .map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
            </select>
          </label>
          <span>
            {matches.length === 0 ? 0 : first + 1}-{first + shown.length} of {matches.length}
          </span>
          <button
            type="button"
            class="icon-button"
            aria-label="Previous page"
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
          >
            <Icon path={mdiChevronLeft} />
          </button>
          <button
            type="button"
            class="icon-button"
            aria-label="Next page"
            disabled={current === lastPage}
            onClick={() => setPage(current + 1)}
          >
            <Icon path={mdiChevronRight} />
          </button>
        </div>
      )}
    </div>
  );
}
