import type { OwnerBakeryRecord } from "../../shared/bakery.ts";
import { getKarachiDateString } from "../../shared/orders.ts";
import { getPlanLimits, type PlanId } from "../../shared/plans.ts";

export interface DailyReportPoint {
  date: string;
  deliveredSales: number;
  verifiedCollections: number;
}

export interface OwnerReportData {
  plan: PlanId;
  simulatedPlanLabel: string;
  sevenDayBreakdownEnabled: boolean;
  deliveredOrdersCount: number;
  activeOrdersCount: number;
  deliveredSalesTotal: number;
  verifiedCollectionsTotal: number;
  dailyBreakdown: DailyReportPoint[] | null;
}

function getLastSevenKarachiDates(now: Date = new Date()): string[] {
  const todayStr = getKarachiDateString(now);
  const [y, m, d] = todayStr.split("-").map(Number);
  const dates: string[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const dt = new Date(Date.UTC(y!, m! - 1, d! - offset));
    dates.push(dt.toISOString().slice(0, 10));
  }
  return dates;
}

function toKarachiDate(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return isoTimestamp.slice(0, 10);
  }
  return getKarachiDateString(parsed);
}

/** Compute scoped owner sales and verified collections without joining items/payments. */
export async function getOwnerReports(
  db: D1Database,
  bakery: OwnerBakeryRecord,
  now: Date = new Date()
): Promise<OwnerReportData> {
  const limits = getPlanLimits(bakery.plan);

  const [ordersRes, paymentsRes] = await Promise.all([
    db
      .prepare(
        `SELECT status, total, delivered_at
         FROM orders
         WHERE bakery_id = ?`
      )
      .bind(bakery.id)
      .all<{ status: string; total: number; delivered_at: string | null }>(),
    db
      .prepare(
        `SELECT amount, reviewed_at, created_at
         FROM payments
         WHERE bakery_id = ? AND status = 'verified'`
      )
      .bind(bakery.id)
      .all<{ amount: number; reviewed_at: string | null; created_at: string }>(),
  ]);

  let deliveredOrdersCount = 0;
  let activeOrdersCount = 0;
  let deliveredSalesTotal = 0;
  const salesByDay = new Map<string, number>();

  for (const row of ordersRes.results ?? []) {
    if (row.status === "delivered") {
      deliveredOrdersCount += 1;
      const amt = Number(row.total);
      deliveredSalesTotal += amt;
      if (row.delivered_at) {
        const day = toKarachiDate(row.delivered_at);
        salesByDay.set(day, (salesByDay.get(day) ?? 0) + amt);
      }
    } else if (row.status !== "rejected" && row.status !== "cancelled") {
      activeOrdersCount += 1;
    }
  }

  let verifiedCollectionsTotal = 0;
  const collectionsByDay = new Map<string, number>();

  for (const row of paymentsRes.results ?? []) {
    const amt = Number(row.amount);
    verifiedCollectionsTotal += amt;
    const ts = row.reviewed_at ?? row.created_at;
    const day = toKarachiDate(ts);
    collectionsByDay.set(day, (collectionsByDay.get(day) ?? 0) + amt);
  }

  let dailyBreakdown: DailyReportPoint[] | null = null;
  if (limits.sevenDayReportsEnabled) {
    dailyBreakdown = getLastSevenKarachiDates(now).map((date) => ({
      date,
      deliveredSales: salesByDay.get(date) ?? 0,
      verifiedCollections: collectionsByDay.get(date) ?? 0,
    }));
  }

  return {
    plan: bakery.plan,
    simulatedPlanLabel: `${limits.name} (Simulated)`,
    sevenDayBreakdownEnabled: limits.sevenDayReportsEnabled,
    deliveredOrdersCount,
    activeOrdersCount,
    deliveredSalesTotal,
    verifiedCollectionsTotal,
    dailyBreakdown,
  };
}
