import * as React from 'react';
import { useSearchParams } from 'react-router';
import { batch, useCreateAtom } from '@tanstack/react-store';
import type {
    ColumnFiltersState,
    PaginationState,
    SortingState,
} from '@tanstack/react-table';

export interface UrlFilterParamMapping {
    /** URL query parameter name, e.g. "status" */
    param: string;
    /** Column id in `columnFilters`, e.g. "status" */
    columnId: string;
}

export interface UrlSyncedGridOptions {
    defaultPageSize: number;
    defaultSorting?: SortingState;
    allowedSortIds?: readonly string[];
    filterParams?: ReadonlyArray<UrlFilterParamMapping>;
}

const EMPTY_FILTERS: ColumnFiltersState = [];
const EMPTY_SORTING: SortingState = [];

function serializeSorting(
    sorting: SortingState,
    defaultSorting: SortingState,
): string | null {
    if (sorting.length === 0) return null;
    const primary = sorting[0];
    const defaultPrimary = defaultSorting[0];
    if (
        sorting.length === defaultSorting.length &&
        defaultPrimary &&
        primary.id === defaultPrimary.id &&
        primary.desc === defaultPrimary.desc
    ) {
        return null;
    }
    return `${primary.id}.${primary.desc ? 'desc' : 'asc'}`;
}

function parseSorting(
    raw: string | null,
    defaultSorting: SortingState,
    allowedSortIds?: readonly string[],
): SortingState {
    if (!raw) return defaultSorting;
    const dotIndex = raw.lastIndexOf('.');
    if (dotIndex <= 0) return defaultSorting;
    const id = raw.slice(0, dotIndex);
    const dir = raw.slice(dotIndex + 1);
    if (dir !== 'asc' && dir !== 'desc') return defaultSorting;
    if (allowedSortIds && !allowedSortIds.includes(id)) return defaultSorting;
    return [{ id, desc: dir === 'desc' }];
}

function parseColumnFilters(
    searchParams: URLSearchParams,
    filterParams: ReadonlyArray<UrlFilterParamMapping>,
): ColumnFiltersState {
    const filters: ColumnFiltersState = [];
    for (const { param, columnId } of filterParams) {
        const value = searchParams.get(param);
        if (value && value !== 'all') {
            filters.push({ id: columnId, value });
        }
    }
    return filters;
}

function parsePagination(
    searchParams: URLSearchParams,
    defaultPageSize: number,
): PaginationState {
    const rawPage = Number(searchParams.get('page'));
    const pageIndex =
        Number.isInteger(rawPage) && rawPage >= 1 ? rawPage - 1 : 0;
    return { pageIndex, pageSize: defaultPageSize };
}

function shallowFiltersEqual(a: ColumnFiltersState, b: ColumnFiltersState) {
    if (a.length !== b.length) return false;
    return a.every(
        (item, idx) => item.id === b[idx]?.id && item.value === b[idx]?.value,
    );
}

function shallowSortingEqual(a: SortingState, b: SortingState) {
    if (a.length !== b.length) return false;
    return a.every(
        (item, idx) => item.id === b[idx]?.id && item.desc === b[idx]?.desc,
    );
}

/**
 * Creates external TanStack Store atoms for filter/sort/pagination slices
 * and synchronizes them bidirectionally with React Router URL search params.
 *
 * Use only on routes where URL shareability / back-navigation persistence
 * is part of the product requirement.
 */
export function useUrlSyncedGridAtoms({
    defaultPageSize,
    defaultSorting = EMPTY_SORTING,
    allowedSortIds,
    filterParams = [],
}: UrlSyncedGridOptions) {
    const [searchParams, setSearchParams] = useSearchParams();

    const initialColumnFilters = parseColumnFilters(searchParams, filterParams);
    const initialSorting = parseSorting(
        searchParams.get('sort'),
        defaultSorting,
        allowedSortIds,
    );
    const initialPagination = parsePagination(searchParams, defaultPageSize);

    const globalFilterAtom = useCreateAtom<string>(
        searchParams.get('q') ?? '',
    );
    const columnFiltersAtom = useCreateAtom<ColumnFiltersState>(
        initialColumnFilters.length > 0 ? initialColumnFilters : EMPTY_FILTERS,
    );
    const sortingAtom = useCreateAtom<SortingState>(initialSorting);
    const paginationAtom = useCreateAtom<PaginationState>(initialPagination);

    const searchParamsRef = React.useRef(searchParams);
    searchParamsRef.current = searchParams;

    const filterParamsRef = React.useRef(filterParams);
    filterParamsRef.current = filterParams;

    const defaultSortingRef = React.useRef(defaultSorting);
    defaultSortingRef.current = defaultSorting;

    const allowedSortIdsRef = React.useRef(allowedSortIds);
    allowedSortIdsRef.current = allowedSortIds;

    const lastWrittenQueryRef = React.useRef<string>(searchParams.toString());

    // Push atom mutations -> URL search params
    React.useEffect(() => {
        const syncAtomsToUrl = () => {
            const next = new URLSearchParams(searchParamsRef.current);

            const q = globalFilterAtom.get().trim();
            if (q) {
                next.set('q', q);
            } else {
                next.delete('q');
            }

            const activeFilters = columnFiltersAtom.get();
            for (const { param, columnId } of filterParamsRef.current) {
                const match = activeFilters.find((f) => f.id === columnId);
                if (
                    match &&
                    typeof match.value === 'string' &&
                    match.value !== 'all' &&
                    match.value.length > 0
                ) {
                    next.set(param, match.value);
                } else {
                    next.delete(param);
                }
            }

            const sortValue = serializeSorting(
                sortingAtom.get(),
                defaultSortingRef.current,
            );
            if (sortValue) {
                next.set('sort', sortValue);
            } else {
                next.delete('sort');
            }

            const { pageIndex } = paginationAtom.get();
            if (pageIndex > 0) {
                next.set('page', String(pageIndex + 1));
            } else {
                next.delete('page');
            }

            const serialized = next.toString();
            if (serialized !== searchParamsRef.current.toString()) {
                lastWrittenQueryRef.current = serialized;
                setSearchParams(next, { replace: true });
            }
        };

        const unsubs = [
            globalFilterAtom.subscribe(syncAtomsToUrl),
            columnFiltersAtom.subscribe(syncAtomsToUrl),
            sortingAtom.subscribe(syncAtomsToUrl),
            paginationAtom.subscribe(syncAtomsToUrl),
        ];

        return () => {
            for (const sub of unsubs) {
                sub.unsubscribe();
            }
        };
    }, [
        globalFilterAtom,
        columnFiltersAtom,
        sortingAtom,
        paginationAtom,
        setSearchParams,
    ]);

    // Pull external URL changes (e.g. Back/Forward navigation) -> atoms
    React.useEffect(() => {
        const currentQuery = searchParams.toString();
        if (currentQuery === lastWrittenQueryRef.current) return;
        lastWrittenQueryRef.current = currentQuery;

        const nextQ = searchParams.get('q') ?? '';
        const nextFilters = parseColumnFilters(
            searchParams,
            filterParamsRef.current,
        );
        const nextSorting = parseSorting(
            searchParams.get('sort'),
            defaultSortingRef.current,
            allowedSortIdsRef.current,
        );
        const nextPagination = parsePagination(searchParams, defaultPageSize);

        batch(() => {
            if (globalFilterAtom.get() !== nextQ) {
                globalFilterAtom.set(nextQ);
            }
            if (!shallowFiltersEqual(columnFiltersAtom.get(), nextFilters)) {
                columnFiltersAtom.set(nextFilters);
            }
            if (!shallowSortingEqual(sortingAtom.get(), nextSorting)) {
                sortingAtom.set(nextSorting);
            }
            const curPage = paginationAtom.get();
            if (
                curPage.pageIndex !== nextPagination.pageIndex ||
                curPage.pageSize !== nextPagination.pageSize
            ) {
                paginationAtom.set(nextPagination);
            }
        });
    }, [
        searchParams,
        defaultPageSize,
        globalFilterAtom,
        columnFiltersAtom,
        sortingAtom,
        paginationAtom,
    ]);

    return React.useMemo(
        () => ({
            globalFilter: globalFilterAtom,
            columnFilters: columnFiltersAtom,
            sorting: sortingAtom,
            pagination: paginationAtom,
        }),
        [globalFilterAtom, columnFiltersAtom, sortingAtom, paginationAtom],
    );
}
