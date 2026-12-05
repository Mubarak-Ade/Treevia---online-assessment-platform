import {
    columnFilteringFeature,
    columnVisibilityFeature,
    createFilteredRowModel,
    createPaginatedRowModel,
    createSortedRowModel,
    filterFn_equals,
    filterFn_equalsString,
    filterFn_includesString,
    globalFilteringFeature,
    rowPaginationFeature,
    rowSelectionFeature,
    rowSortingFeature,
    sortFn_alphanumeric,
    sortFn_basic,
    sortFn_datetime,
    sortFn_text,
    tableFeatures,
    type CellData,
    type ColumnDef,
    type RowData,
    type TableState,
} from '@tanstack/react-table';

/**
 * Per-column metadata supported across Treevia data grids.
 * Declared via the phantom `columnMeta` slot on `dataGridFeatures`
 * so column definitions remain strongly typed without global module merging.
 */
export interface DataGridColumnMeta {
    align?: 'left' | 'center' | 'right';
    headerClassName?: string;
    cellClassName?: string;
    footerClassName?: string;
    sortLabel?: string;
}

/**
 * Stable, module-scope TanStack Table v9 feature registry for Treevia.
 *
 * Includes only the plugins, row-model factories, and individual built-in
 * filter/sort functions required by the product (tree-shakeable):
 * - Column + global filtering (search, status tabs, course filter)
 * - Column visibility (for filter/sort-only columns and optional visibility toggles)
 * - Row sorting (alphanumeric, text, datetime, basic)
 * - Client/manual row pagination
 * - Multi/single row selection
 */
export const dataGridFeatures = tableFeatures({
    columnFilteringFeature,
    columnVisibilityFeature,
    globalFilteringFeature,
    filteredRowModel: createFilteredRowModel(),
    filterFns: {
        includesString: filterFn_includesString,
        equalsString: filterFn_equalsString,
        equals: filterFn_equals,
    },
    rowSortingFeature,
    sortedRowModel: createSortedRowModel(),
    sortFns: {
        alphanumeric: sortFn_alphanumeric,
        text: sortFn_text,
        datetime: sortFn_datetime,
        basic: sortFn_basic,
    },
    rowPaginationFeature,
    paginatedRowModel: createPaginatedRowModel(),
    rowSelectionFeature,
    columnMeta: {} as DataGridColumnMeta,
});

export type DataGridFeatures = typeof dataGridFeatures;
export type DataGridTableState = TableState<DataGridFeatures>;
export type DataGridColumnDef<
    TData extends RowData,
    TValue extends CellData = CellData,
> = ColumnDef<DataGridFeatures, TData, TValue>;
