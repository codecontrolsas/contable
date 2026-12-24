import { PermissionGuard } from '@/shared/components/common/PermissionGuard';
import { getActiveCompanyId } from '@/shared/lib/company';
import {
  getDashboardKPIs,
  getSalesTrend,
  getPurchasesTrend,
  getSalesShareByCustomer,
  getPurchasesShareBySupplier,
  getProfitabilityTrend,
  getExpenseCategories,
  getCriticalStockProducts,
  getRecentAlerts,
  getTopClientDebts,
  getTopSupplierDebts,
  getTopSellingProducts,
  getWeeklySalesComparison,
  getPaymentMethodBreakdown,
  getUpcomingDueDates,
  getFollowupWidget,
} from './actions.server';
import { _DashboardGrid } from './components/_DashboardGrid';
import moment from 'moment';

interface DashboardContentProps {
  period?: string;
  monthsRange?: number;
}

export async function DashboardContent({ period, monthsRange = 6 }: DashboardContentProps) {
  const validPeriod = period && moment(period, 'YYYY-MM', true).isValid() ? period : undefined;
  const displayPeriod = validPeriod || moment().format('YYYY-MM');
  const isCurrentMonth = !validPeriod || moment(validPeriod, 'YYYY-MM').isSame(moment(), 'month');
  const periodLabel = moment(displayPeriod, 'YYYY-MM').format('MMMM YYYY');
  const rangeStart = moment(displayPeriod, 'YYYY-MM').subtract(monthsRange - 1, 'months');
  const rangeLabel = `De ${rangeStart.format('MMMM YYYY')} a ${periodLabel}`;

  const companyId = (await getActiveCompanyId()) ?? '';

  const [
    kpis, salesTrend, purchasesTrend, profitabilityTrend, expenseCategories, criticalStock, alerts,
    topClientDebts, topSupplierDebts, topProducts, weeklySales, paymentMethods, upcomingDueDates,
    salesByCustomer, purchasesBySupplier, followup,
  ] = await Promise.all([
    getDashboardKPIs(validPeriod),
    getSalesTrend(validPeriod, monthsRange),
    getPurchasesTrend(validPeriod, monthsRange),
    getProfitabilityTrend(validPeriod, undefined, monthsRange),
    getExpenseCategories(),
    getCriticalStockProducts(),
    getRecentAlerts(validPeriod),
    getTopClientDebts(),
    getTopSupplierDebts(),
    getTopSellingProducts(),
    getWeeklySalesComparison(),
    getPaymentMethodBreakdown(),
    getUpcomingDueDates(),
    getSalesShareByCustomer(validPeriod, monthsRange),
    getPurchasesShareBySupplier(validPeriod, monthsRange),
    getFollowupWidget(),
  ]);

  return (
    <PermissionGuard module="dashboard" action="view" redirect>
      <_DashboardGrid
        companyId={companyId}
        isCurrentMonth={isCurrentMonth}
        periodLabel={periodLabel}
        rangeLabel={rangeLabel}
        displayPeriod={displayPeriod}
        monthsRange={monthsRange}
        validPeriod={validPeriod}
        kpis={kpis}
        salesTrend={salesTrend}
        purchasesTrend={purchasesTrend}
        salesByCustomer={salesByCustomer}
        purchasesBySupplier={purchasesBySupplier}
        profitabilityTrend={profitabilityTrend}
        expenseCategories={expenseCategories}
        criticalStock={criticalStock}
        alerts={alerts}
        topClientDebts={topClientDebts}
        topSupplierDebts={topSupplierDebts}
        topProducts={topProducts}
        weeklySales={weeklySales}
        paymentMethods={paymentMethods}
        upcomingDueDates={upcomingDueDates}
        followup={followup}
      />
    </PermissionGuard>
  );
}
