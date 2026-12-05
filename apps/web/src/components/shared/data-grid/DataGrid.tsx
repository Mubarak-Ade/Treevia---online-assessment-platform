import * as React from 'react';
import {
    Subscribe,
    type Cell,
    type Header,
    type Row,
    type RowData,
    type SortDirection,
} from '@tanstack/react-table';
import type { DataGridColumnDef, DataGridFeatures } from './features';
import {
    useDataGrid,
    type DataGridTableInstance,
    type UseDataGridOptions,
} from './tableHook';

export interface DataGridClassNames {
    root?: string;
    scrollContainer?: string;
    table?: string;
    caption?: string;
    thead?: string;
    headerRow?: string;
    th?: string;
    sortButton?: string;
    tbody?: string;
    row?: string;
    td?: string;
    tfoot?: string;
    footerRow?: string;
    footerCell?: string;
    emptyCell?: string;
}

/**
 * Optional UI component overrides for semantic table elements (e.g. shadcn/ui Table).
 * When omitted, DataGrid renders plain, unstyled semantic HTML elements.
 */
export interface DataGridSlots {
    ScrollContainer?: React.ComponentType<{
        className?: string;
        children: React.ReactNode;
    }>;
    Table?: React.ComponentType<React.ComponentProps<'table'>>;
    Caption?: React.ComponentType<React.ComponentProps<'caption'>>;
    Header?: React.ComponentType<React.ComponentProps<'thead'>>;
    Body?: React.ComponentType<React.ComponentProps<'tbody'>>;
    Footer?: React.ComponentType<React.ComponentProps<'tfoot'>>;
    Row?: React.ComponentType<React.ComponentProps<'tr'>>;
    Head?: React.ComponentType<React.ComponentProps<'th'>>;
    Cell?: React.ComponentType<React.ComponentProps<'td'>>;
}

type ResolvedSlots = {
    ScrollContainer: React.ComponentType<{
        className?: string;
        children: React.ReactNode;
    }>;
    Table: React.ElementType;
    Caption: React.ElementType;
    Header: React.ElementType;
    Body: React.ElementType;
    Footer: React.ElementType;
    Row: React.ElementType;
    Head: React.ElementType;
    Cell: React.ElementType;
};

function DefaultScrollContainer({
    className,
    children,
}: {
    className?: string;
    children: React.ReactNode;
}) {
    return (
        <div data-slot="datagrid-scroll" className={className}>
            {children}
        </div>
    );
}

function resolveSlots(slots?: DataGridSlots): ResolvedSlots {
    return {
        ScrollContainer: slots?.ScrollContainer ?? DefaultScrollContainer,
        Table: slots?.Table ?? 'table',
        Caption: slots?.Caption ?? 'caption',
        Header: slots?.Header ?? 'thead',
        Body: slots?.Body ?? 'tbody',
        Footer: slots?.Footer ?? 'tfoot',
        Row: slots?.Row ?? 'tr',
        Head: slots?.Head ?? 'th',
        Cell: slots?.Cell ?? 'td',
    };
}

export interface DataGridRenderProps<TData extends RowData> {
    caption?: React.ReactNode;
    className?: string;
    classNames?: DataGridClassNames;
    slots?: DataGridSlots;
    isLoading?: boolean;
    renderLoading?: () => React.ReactNode;
    renderEmpty?: () => React.ReactNode;
    renderSortIcon?: (sorted: false | SortDirection) => React.ReactNode;
    showFooter?: boolean;
    onRowClick?: (row: Row<DataGridFeatures, TData>) => void;
    getRowClassName?: (
        row: Row<DataGridFeatures, TData>,
        isSelected: boolean,
    ) => string | undefined;
    'aria-label'?: string;
}

export interface DataGridWithTableProps<TData extends RowData>
    extends DataGridRenderProps<TData> {
    table: DataGridTableInstance<TData, any>;
    data?: never;
    columns?: never;
}

export type DataGridWithOptionsProps<TData extends RowData> =
    DataGridRenderProps<TData> &
        UseDataGridOptions<TData> & {
            table?: never;
            columns: ReadonlyArray<DataGridColumnDef<TData, any>>;
            data: TData[];
        };

export type DataGridProps<TData extends RowData> =
    | DataGridWithTableProps<TData>
    | DataGridWithOptionsProps<TData>;

const DataGridInstanceContext =
    React.createContext<DataGridTableInstance<any, any> | null>(null);

export function useDataGridInstance<TData extends RowData = RowData>() {
    const table = React.useContext(DataGridInstanceContext);
    if (!table) {
        throw new Error(
            'useDataGridInstance must be used within <DataGrid.Provider> or <DataGrid>.',
        );
    }
    return table as DataGridTableInstance<TData, any>;
}

function joinClasses(...parts: Array<string | undefined | false | null>) {
    return parts.filter(Boolean).join(' ') || undefined;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    return Boolean(
        target.closest(
            'button, a, input, select, textarea, [role="checkbox"], [data-row-click-ignore]',
        ),
    );
}

function getAlignClass(align?: 'left' | 'center' | 'right') {
    if (align === 'center') return 'text-center';
    if (align === 'right') return 'text-right';
    return undefined;
}

function DataGridProvider<TData extends RowData>({
    table,
    children,
}: {
    table: DataGridTableInstance<TData, any>;
    children: React.ReactNode;
}) {
    return (
        <DataGridInstanceContext.Provider
            value={table as unknown as DataGridTableInstance<any, any>}
        >
            {children}
        </DataGridInstanceContext.Provider>
    );
}

function DataGridHeaderCell<TData extends RowData>({
    table,
    header,
    classNames,
    slots,
    renderSortIcon,
}: {
    table: DataGridTableInstance<TData, any>;
    header: Header<DataGridFeatures, TData, unknown>;
    classNames?: DataGridClassNames;
    slots: ResolvedSlots;
    renderSortIcon?: (sorted: false | SortDirection) => React.ReactNode;
}) {
    const Head = slots.Head;
    const meta = header.column.columnDef.meta;
    const canSort = !header.isPlaceholder && header.column.getCanSort();
    const thClass = joinClasses(
        classNames?.th,
        getAlignClass(meta?.align),
        meta?.headerClassName,
    );

    if (header.isPlaceholder) {
        return (
            <Head
                colSpan={header.colSpan > 1 ? header.colSpan : undefined}
                className={thClass}
            />
        );
    }

    if (!canSort) {
        return (
            <Head
                scope="col"
                colSpan={header.colSpan > 1 ? header.colSpan : undefined}
                className={thClass}
            >
                <table.FlexRender header={header} />
            </Head>
        );
    }

    return (
        <Subscribe
            source={table.atoms.sorting}
            selector={(sorting) => {
                const entry = sorting.find((s) => s.id === header.column.id);
                if (!entry) return false as const;
                return entry.desc ? ('desc' as const) : ('asc' as const);
            }}
        >
            {(sorted) => {
                const ariaSort =
                    sorted === 'asc'
                        ? 'ascending'
                        : sorted === 'desc'
                          ? 'descending'
                          : 'none';
                const alignRight = meta?.align === 'right';
                return (
                    <Head
                        data-can-sort="true"
                        data-sorted={sorted || undefined}
                        scope="col"
                        aria-sort={ariaSort}
                        colSpan={header.colSpan > 1 ? header.colSpan : undefined}
                        className={thClass}
                    >
                        <button
                            type="button"
                            data-slot="datagrid-sort-button"
                            onClick={header.column.getToggleSortingHandler()}
                            className={joinClasses(
                                classNames?.sortButton,
                                alignRight ? 'ml-auto' : undefined,
                            )}
                        >
                            <span>
                                <table.FlexRender header={header} />
                            </span>
                            {renderSortIcon ? renderSortIcon(sorted) : null}
                        </button>
                    </Head>
                );
            }}
        </Subscribe>
    );
}

function DataGridBodyCell<TData extends RowData>({
    table,
    cell,
    classNames,
    slots,
}: {
    table: DataGridTableInstance<TData, any>;
    cell: Cell<DataGridFeatures, TData, unknown>;
    classNames?: DataGridClassNames;
    slots: ResolvedSlots;
}) {
    const CellComp = slots.Cell;
    const meta = cell.column.columnDef.meta;
    return (
        <CellComp
            className={joinClasses(
                classNames?.td,
                getAlignClass(meta?.align),
                meta?.cellClassName,
            )}
        >
            <table.FlexRender cell={cell} />
        </CellComp>
    );
}

function DataGridBodyRow<TData extends RowData>({
    table,
    row,
    classNames,
    slots,
    onRowClick,
    getRowClassName,
}: {
    table: DataGridTableInstance<TData, any>;
    row: Row<DataGridFeatures, TData>;
    classNames?: DataGridClassNames;
    slots: ResolvedSlots;
    onRowClick?: (row: Row<DataGridFeatures, TData>) => void;
    getRowClassName?: (
        row: Row<DataGridFeatures, TData>,
        isSelected: boolean,
    ) => string | undefined;
}) {
    const RowComp = slots.Row;

    const handleClick = onRowClick
        ? (event: React.MouseEvent<HTMLTableRowElement>) => {
              if (isInteractiveTarget(event.target)) return;
              onRowClick(row);
          }
        : undefined;

    const handleKeyDown = onRowClick
        ? (event: React.KeyboardEvent<HTMLTableRowElement>) => {
              if (event.target !== event.currentTarget) return;
              if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onRowClick(row);
              }
          }
        : undefined;

    return (
        <Subscribe
            source={table.atoms.rowSelection}
            selector={(selection) => Boolean(selection?.[row.id])}
        >
            {(isSelected) => (
                <RowComp
                    data-selected={isSelected ? 'true' : undefined}
                    data-state={isSelected ? 'selected' : undefined}
                    data-clickable={onRowClick ? 'true' : undefined}
                    aria-selected={row.getCanSelect() ? isSelected : undefined}
                    tabIndex={onRowClick ? 0 : undefined}
                    onClick={handleClick}
                    onKeyDown={handleKeyDown}
                    className={joinClasses(
                        classNames?.row,
                        getRowClassName?.(row, isSelected),
                    )}
                >
                    {row.getVisibleCells().map((cell) => (
                        <DataGridBodyCell
                            key={cell.id}
                            table={table}
                            cell={cell}
                            classNames={classNames}
                            slots={slots}
                        />
                    ))}
                </RowComp>
            )}
        </Subscribe>
    );
}

function DataGridRenderer<TData extends RowData>({
    table,
    caption,
    className,
    classNames,
    slots: rawSlots,
    isLoading = false,
    renderLoading,
    renderEmpty,
    renderSortIcon,
    showFooter = false,
    onRowClick,
    getRowClassName,
    'aria-label': ariaLabel,
}: DataGridWithTableProps<TData>) {
    if (isLoading && renderLoading) {
        return (
            <div
                data-slot="datagrid-root"
                className={joinClasses(classNames?.root, className)}
            >
                {renderLoading()}
            </div>
        );
    }

    const slots = resolveSlots(rawSlots);
    const {
        ScrollContainer,
        Table: TableComp,
        Caption: CaptionComp,
        Header: HeaderComp,
        Body: BodyComp,
        Footer: FooterComp,
        Row: RowComp,
        Cell: CellComp,
    } = slots;

    const headerGroups = table.getHeaderGroups();
    const footerGroups = showFooter ? table.getFooterGroups() : [];
    const columnCount = table.getVisibleLeafColumns().length || 1;

    return (
        <DataGridProvider table={table}>
            <div
                data-slot="datagrid-root"
                className={joinClasses(classNames?.root, className)}
            >
                <ScrollContainer className={classNames?.scrollContainer}>
                    <TableComp aria-label={ariaLabel} className={classNames?.table}>
                        {caption ? (
                            <CaptionComp className={classNames?.caption}>
                                {caption}
                            </CaptionComp>
                        ) : null}

                        <HeaderComp className={classNames?.thead}>
                            {headerGroups.map((headerGroup) => (
                                <RowComp
                                    key={headerGroup.id}
                                    className={classNames?.headerRow}
                                >
                                    {headerGroup.headers.map((header) => (
                                        <DataGridHeaderCell
                                            key={header.id}
                                            table={table}
                                            header={header}
                                            classNames={classNames}
                                            slots={slots}
                                            renderSortIcon={renderSortIcon}
                                        />
                                    ))}
                                </RowComp>
                            ))}
                        </HeaderComp>

                        <table.Subscribe
                            selector={(state) => ({
                                sorting: state.sorting,
                                columnFilters: state.columnFilters,
                                columnVisibility: state.columnVisibility,
                                globalFilter: state.globalFilter,
                                pagination: state.pagination,
                            })}
                        >
                            {() => {
                                const rows = table.getRowModel().rows;
                                return (
                                    <BodyComp className={classNames?.tbody}>
                                        {rows.length === 0 ? (
                                            <RowComp>
                                                <CellComp
                                                    colSpan={columnCount}
                                                    className={
                                                        classNames?.emptyCell
                                                    }
                                                >
                                                    {renderEmpty
                                                        ? renderEmpty()
                                                        : null}
                                                </CellComp>
                                            </RowComp>
                                        ) : (
                                            rows.map((row) => (
                                                <DataGridBodyRow
                                                    key={row.id}
                                                    table={table}
                                                    row={row}
                                                    classNames={classNames}
                                                    slots={slots}
                                                    onRowClick={onRowClick}
                                                    getRowClassName={
                                                        getRowClassName
                                                    }
                                                />
                                            ))
                                        )}
                                    </BodyComp>
                                );
                            }}
                        </table.Subscribe>

                        {showFooter && footerGroups.length > 0 ? (
                            <FooterComp className={classNames?.tfoot}>
                                {footerGroups.map((footerGroup) => (
                                    <RowComp
                                        key={footerGroup.id}
                                        className={classNames?.footerRow}
                                    >
                                        {footerGroup.headers.map((footer) => {
                                            const meta =
                                                footer.column.columnDef.meta;
                                            return (
                                                <CellComp
                                                    key={footer.id}
                                                    colSpan={
                                                        footer.colSpan > 1
                                                            ? footer.colSpan
                                                            : undefined
                                                    }
                                                    className={joinClasses(
                                                        classNames?.footerCell,
                                                        getAlignClass(
                                                            meta?.align,
                                                        ),
                                                        meta?.footerClassName,
                                                    )}
                                                >
                                                    {footer.isPlaceholder ? null : (
                                                        <table.FlexRender
                                                            footer={footer}
                                                        />
                                                    )}
                                                </CellComp>
                                            );
                                        })}
                                    </RowComp>
                                ))}
                            </FooterComp>
                        ) : null}
                    </TableComp>
                </ScrollContainer>
            </div>
        </DataGridProvider>
    );
}

function StandaloneDataGrid<TData extends RowData>(
    props: DataGridWithOptionsProps<TData>,
) {
    const {
        caption,
        className,
        classNames,
        slots,
        isLoading,
        renderLoading,
        renderEmpty,
        renderSortIcon,
        showFooter,
        onRowClick,
        getRowClassName,
        'aria-label': ariaLabel,
        ...tableOptions
    } = props;

    const table = useDataGrid(tableOptions);

    return (
        <DataGridRenderer
            table={table}
            caption={caption}
            className={className}
            classNames={classNames}
            slots={slots}
            isLoading={isLoading}
            renderLoading={renderLoading}
            renderEmpty={renderEmpty}
            renderSortIcon={renderSortIcon}
            showFooter={showFooter}
            onRowClick={onRowClick}
            getRowClassName={getRowClassName}
            aria-label={ariaLabel}
        />
    );
}

/**
 * Headless pagination render-prop primitive backed by TanStack Store subscriptions.
 */
export interface DataGridPaginationRenderContext {
    pageIndex: number;
    pageSize: number;
    pageCount: number;
    rowCount: number;
    startRow: number;
    endRow: number;
    canPreviousPage: boolean;
    canNextPage: boolean;
    previousPage: () => void;
    nextPage: () => void;
    setPageIndex: (index: number) => void;
    setPageSize: (size: number) => void;
}

function DataGridPagination<TData extends RowData>({
    table: explicitTable,
    children,
}: {
    table?: DataGridTableInstance<TData, any>;
    children: (ctx: DataGridPaginationRenderContext) => React.ReactNode;
}) {
    const contextTable = React.useContext(DataGridInstanceContext);
    const table = (explicitTable ?? contextTable) as DataGridTableInstance<
        TData,
        any
    > | null;
    if (!table) {
        throw new Error(
            'DataGrid.Pagination requires a `table` prop or <DataGrid.Provider>.',
        );
    }

    return (
        <table.Subscribe
            selector={(state) => ({
                pagination: state.pagination,
                columnFilters: state.columnFilters,
                globalFilter: state.globalFilter,
                sorting: state.sorting,
            })}
        >
            {({ pagination }) => {
                const rowCount = table.getRowCount();
                const pageCount = table.getPageCount();
                const startRow =
                    rowCount === 0
                        ? 0
                        : pagination.pageIndex * pagination.pageSize + 1;
                const endRow = Math.min(
                    (pagination.pageIndex + 1) * pagination.pageSize,
                    rowCount,
                );

                return children({
                    pageIndex: pagination.pageIndex,
                    pageSize: pagination.pageSize,
                    pageCount,
                    rowCount,
                    startRow,
                    endRow,
                    canPreviousPage: table.getCanPreviousPage(),
                    canNextPage: table.getCanNextPage(),
                    previousPage: () => table.previousPage(),
                    nextPage: () => table.nextPage(),
                    setPageIndex: (index: number) => table.setPageIndex(index),
                    setPageSize: (size: number) => table.setPageSize(size),
                });
            }}
        </table.Subscribe>
    );
}

/**
 * Headless search render-prop primitive subscribed to `table.atoms.globalFilter`.
 */
function DataGridSearch<TData extends RowData>({
    table: explicitTable,
    children,
}: {
    table?: DataGridTableInstance<TData, any>;
    children: (ctx: {
        value: string;
        onChange: (value: string) => void;
    }) => React.ReactNode;
}) {
    const contextTable = React.useContext(DataGridInstanceContext);
    const table = (explicitTable ?? contextTable) as DataGridTableInstance<
        TData,
        any
    > | null;
    if (!table) {
        throw new Error(
            'DataGrid.Search requires a `table` prop or <DataGrid.Provider>.',
        );
    }

    return (
        <Subscribe source={table.atoms.globalFilter}>
            {(globalFilter) =>
                children({
                    value: typeof globalFilter === 'string' ? globalFilter : '',
                    onChange: (value: string) => table.setGlobalFilter(value),
                })
            }
        </Subscribe>
    );
}

/**
 * Headless selection summary primitive subscribed to `table.atoms.rowSelection`.
 */
function DataGridSelectionSummary<TData extends RowData>({
    table: explicitTable,
    children,
}: {
    table?: DataGridTableInstance<TData, any>;
    children: (ctx: {
        selectedCount: number;
        selectedIds: string[];
        clearSelection: () => void;
    }) => React.ReactNode;
}) {
    const contextTable = React.useContext(DataGridInstanceContext);
    const table = (explicitTable ?? contextTable) as DataGridTableInstance<
        TData,
        any
    > | null;
    if (!table) {
        throw new Error(
            'DataGrid.SelectionSummary requires a `table` prop or <DataGrid.Provider>.',
        );
    }

    return (
        <Subscribe source={table.atoms.rowSelection}>
            {(rowSelection) => {
                const selectedIds = Object.keys(rowSelection || {}).filter(
                    (id) => Boolean(rowSelection[id]),
                );
                return children({
                    selectedCount: selectedIds.length,
                    selectedIds,
                    clearSelection: () => table.resetRowSelection(true),
                });
            }}
        </Subscribe>
    );
}

/**
 * Reusable, headless TanStack Table v9 DataGrid.
 * Accepts either a pre-built `table` from `useDataGrid` or `data` + `columns` options.
 */
function DataGridRoot<TData extends RowData>(props: DataGridProps<TData>) {
    if (props.table) {
        return <DataGridRenderer {...props} />;
    }
    return <StandaloneDataGrid {...props} />;
}

export const DataGrid = Object.assign(DataGridRoot, {
    Provider: DataGridProvider,
    Pagination: DataGridPagination,
    Search: DataGridSearch,
    SelectionSummary: DataGridSelectionSummary,
});
