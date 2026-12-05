import * as React from 'react';
import {
    ArrowDown,
    ArrowUp,
    ArrowUpDown,
    ChevronLeft,
    ChevronRight,
} from 'lucide-react';
import {
    Subscribe,
    type Row,
    type RowData,
    type SortDirection,
    type Table as CoreTable,
} from '@tanstack/react-table';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Table,
    TableBody,
    TableCaption,
    TableCell,
    TableFooter,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import type { DataGridFeatures } from './features';
import type { DataGridTableInstance } from './tableHook';
import {
    DataGrid,
    type DataGridClassNames,
    type DataGridProps,
    type DataGridSlots,
} from './DataGrid';

function PassthroughScrollContainer({
    children,
}: {
    className?: string;
    children: React.ReactNode;
}) {
    return <>{children}</>;
}

/**
 * Slot mapping that renders the headless DataGrid through shadcn/ui's Table primitives.
 * `Table` from `@/components/ui/table` already provides the `overflow-x-auto` container.
 */
export const shadcnTableSlots: DataGridSlots = {
    ScrollContainer: PassthroughScrollContainer,
    Table,
    Caption: TableCaption,
    Header: TableHeader,
    Body: TableBody,
    Footer: TableFooter,
    Row: TableRow,
    Head: TableHead,
    Cell: TableCell,
};

/**
 * Standard Treevia Tailwind classNames preset layered on top of shadcn Table primitives.
 */
export const treeviaDataGridClassNames: DataGridClassNames = {
    root: 'rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs',
    thead: 'bg-slate-50/80 border-b border-slate-200',
    headerRow: 'hover:bg-transparent',
    th: 'px-4 py-3 text-xs font-semibold text-slate-600 uppercase tracking-wider',
    sortButton:
        'inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-slate-600 hover:text-slate-900 transition-colors cursor-pointer select-none focus-visible:outline-none focus-visible:text-emerald-700',
    row: 'border-b border-slate-100 hover:bg-slate-50/40 data-[clickable=true]:cursor-pointer data-[clickable=true]:hover:bg-slate-50/80 data-[clickable=true]:active:bg-slate-100/70 data-[state=selected]:bg-emerald-50/40',
    td: 'px-4 py-3.5 text-sm text-slate-700 whitespace-normal',
    emptyCell: 'p-0',
};

/**
 * Embedded card-flush variant (no outer border/radius when already wrapped inside a Card).
 */
export const treeviaEmbeddedGridClassNames: DataGridClassNames = {
    ...treeviaDataGridClassNames,
    root: 'w-full overflow-hidden',
};

export function DataGridSortIcon({
    sorted,
    className,
}: {
    sorted: false | SortDirection;
    className?: string;
}) {
    if (sorted === 'asc') {
        return <ArrowUp className={cn('w-3.5 h-3.5 text-emerald-700', className)} />;
    }
    if (sorted === 'desc') {
        return <ArrowDown className={cn('w-3.5 h-3.5 text-emerald-700', className)} />;
    }
    return <ArrowUpDown className={cn('w-3 h-3 text-slate-400 opacity-70', className)} />;
}

/**
 * Reusable shadcn Table UI adapter over the headless `<DataGrid>`.
 */
export function ShadcnDataGrid<TData extends RowData>(
    props: DataGridProps<TData> & { embedded?: boolean },
) {
    const {
        embedded = false,
        slots,
        classNames,
        renderSortIcon,
        ...rest
    } = props;

    const baseClassNames = embedded
        ? treeviaEmbeddedGridClassNames
        : treeviaDataGridClassNames;

    const mergedClassNames: DataGridClassNames = classNames
        ? { ...baseClassNames, ...classNames }
        : baseClassNames;

    const mergedSlots: DataGridSlots = slots
        ? { ...shadcnTableSlots, ...slots }
        : shadcnTableSlots;

    return (
        <DataGrid
            {...(rest as DataGridProps<TData>)}
            slots={mergedSlots}
            classNames={mergedClassNames}
            renderSortIcon={
                renderSortIcon ?? ((sorted) => <DataGridSortIcon sorted={sorted} />)
            }
        />
    );
}

/**
 * Header select-all checkbox subscribed reactively to `rowSelection` and row-model slices.
 */
export function DataGridSelectAllCheckbox<TData extends RowData>({
    table,
    ariaLabel = 'Select all rows on this page',
    className,
}: {
    table: CoreTable<DataGridFeatures, TData>;
    ariaLabel?: string;
    className?: string;
}) {
    return (
        <Subscribe
            source={table.store}
            selector={(state) => ({
                rowSelection: state.rowSelection,
                pagination: state.pagination,
                columnFilters: state.columnFilters,
                globalFilter: state.globalFilter,
            })}
        >
            {() => {
                const isAllSelected = table.getIsAllPageRowsSelected();
                const isSomeSelected = table.getIsSomePageRowsSelected();
                const checked: boolean | 'indeterminate' = isAllSelected
                    ? true
                    : isSomeSelected
                      ? 'indeterminate'
                      : false;

                return (
                    <Checkbox
                        aria-label={ariaLabel}
                        checked={checked}
                        onClick={() => table.toggleAllPageRowsSelected()}
                        className={cn('h-4 w-4', className)}
                    />
                );
            }}
        </Subscribe>
    );
}

/**
 * Row selection checkbox subscribed to its own row id in `table.atoms.rowSelection`.
 * Bridges Radix Checkbox clicks to `row.getToggleSelectedHandler()` so Shift-range
 * selection works consistently.
 */
export function DataGridSelectRowCheckbox<TData extends RowData>({
    row,
    ariaLabel = 'Select row',
    className,
}: {
    row: Row<DataGridFeatures, TData>;
    ariaLabel?: string;
    className?: string;
}) {
    return (
        <Subscribe
            source={row.table.atoms.rowSelection}
            selector={(selection) => Boolean(selection?.[row.id])}
        >
            {(isSelected) => {
                const toggleHandler = row.getToggleSelectedHandler();
                return (
                    <Checkbox
                        aria-label={ariaLabel}
                        checked={isSelected}
                        disabled={!row.getCanSelect()}
                        onClick={(event) => {
                            event.stopPropagation();
                            toggleHandler({
                                target: { checked: !isSelected },
                                shiftKey: event.shiftKey,
                                nativeEvent: event.nativeEvent,
                            });
                        }}
                        className={cn('h-4 w-4', className)}
                    />
                );
            }}
        </Subscribe>
    );
}

/**
 * Styled pagination footer built on top of headless `<DataGrid.Pagination>`.
 */
export function DataGridPaginationBar<TData extends RowData>({
    table,
    itemLabel = 'items',
    isRefetching = false,
    onPageChange,
    rightExtra,
    className,
}: {
    table: DataGridTableInstance<TData, any>;
    itemLabel?: string;
    isRefetching?: boolean;
    onPageChange?: (pageIndex: number) => void;
    rightExtra?: React.ReactNode;
    className?: string;
}) {
    return (
        <DataGrid.Pagination table={table}>
            {({
                pageIndex,
                pageCount,
                rowCount,
                startRow,
                endRow,
                canPreviousPage,
                canNextPage,
                previousPage,
                nextPage,
                setPageIndex,
            }) => {
                if (rowCount === 0) return null;

                const goToPage = (nextIndex: number) => {
                    setPageIndex(nextIndex);
                    onPageChange?.(nextIndex);
                };

                return (
                    <nav
                        aria-label="Table pagination"
                        className={cn(
                            'flex items-center justify-between px-6 py-3 border-t border-slate-100',
                            className,
                        )}
                    >
                        <div className="flex items-center gap-3">
                            <span className="text-xs text-slate-500">
                                Showing {startRow} to {endRow} of {rowCount} {itemLabel}
                            </span>
                            {rightExtra}
                            {isRefetching ? (
                                <span
                                    className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-slate-300 border-t-slate-600"
                                    aria-label="Refreshing"
                                />
                            ) : null}
                        </div>
                        <div className="flex items-center gap-1">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                aria-label="Previous page"
                                className="h-7 w-7 p-0 border-slate-200"
                                onClick={() => {
                                    previousPage();
                                    onPageChange?.(Math.max(0, pageIndex - 1));
                                }}
                                disabled={!canPreviousPage}
                            >
                                <ChevronLeft className="w-3.5 h-3.5" />
                            </Button>
                            {Array.from({ length: pageCount }).map((_, i) => (
                                <Button
                                    key={i}
                                    type="button"
                                    variant={pageIndex === i ? 'default' : 'outline'}
                                    size="sm"
                                    aria-label={`Page ${i + 1}`}
                                    aria-current={pageIndex === i ? 'page' : undefined}
                                    className={cn(
                                        'h-7 w-7 p-0 text-xs',
                                        pageIndex === i
                                            ? 'bg-emerald-700 border-emerald-700 text-white hover:bg-emerald-800'
                                            : 'border-slate-200',
                                    )}
                                    onClick={() => goToPage(i)}
                                >
                                    {i + 1}
                                </Button>
                            ))}
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                aria-label="Next page"
                                className="h-7 w-7 p-0 border-slate-200"
                                onClick={() => {
                                    nextPage();
                                    onPageChange?.(pageIndex + 1);
                                }}
                                disabled={!canNextPage}
                            >
                                <ChevronRight className="w-3.5 h-3.5" />
                            </Button>
                        </div>
                    </nav>
                );
            }}
        </DataGrid.Pagination>
    );
}
