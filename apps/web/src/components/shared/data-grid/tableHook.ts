import {
    createTableHook,
    type ReactTable,
    type RowData,
    type TableOptions,
} from '@tanstack/react-table';
import { dataGridFeatures, type DataGridFeatures, type DataGridTableState } from './features';

/**
 * Module-scope TanStack Table v9 hook factory bound to `dataGridFeatures`.
 * Kept acyclic for Vite HMR stability.
 */
export const {
    appFeatures: dataGridAppFeatures,
    createAppColumnHelper: createDataGridColumnHelper,
    useAppTable: useDataGrid,
    useTableContext: useDataGridContext,
    useCellContext: useDataGridCellContext,
    useHeaderContext: useDataGridHeaderContext,
} = createTableHook({
    features: dataGridFeatures,
    getColumnCanGlobalFilter: (column) => column.id !== 'select' && column.id !== 'actions',
});

export type DataGridTableInstance<
    TData extends RowData,
    TSelected = DataGridTableState,
> = ReactTable<DataGridFeatures, TData, TSelected>;

export type UseDataGridOptions<TData extends RowData> = Omit<
    TableOptions<DataGridFeatures, TData>,
    'features'
>;
