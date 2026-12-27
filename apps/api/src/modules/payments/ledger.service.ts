import type { Prisma, PrismaClient } from "@prisma/client";
import {
  OFFLINE_PAYMENT_METHODS,
  ONLINE_PAYMENT_METHODS,
} from "@terakoya/shared";

export type LedgerDbClient = Prisma.TransactionClient | PrismaClient;

const BALANCE_ENTRY_TYPES = [
  "NET_PROVIDER_CREDIT",
  "REFUND_DEBIT_PROVIDER",
  "PAYOUT_DEBIT",
  "PAYOUT_REVERSAL",
] as const;

const FEE_ENTRY_TYPES = ["PLATFORM_FEE", "REFUND_REVERSAL_FEE"] as const;

export interface ProviderBalances {
  availableBalance: number;
  pendingPayout: number;
  totalOnlineRevenue: number;
  totalOfflineRevenue: number;
  totalPlatformFees: number;
  totalWithdrawn: number;
}

export async function computeProviderBalances(
  tx: LedgerDbClient,
  providerId: string
): Promise<ProviderBalances> {
  const [
    balanceAgg,
    feeAgg,
    pendingPayoutAgg,
    completedPayoutAgg,
    onlineRevenueAgg,
    offlineRevenueAgg,
  ] = await Promise.all([
    tx.ledgerEntry.aggregate({
      where: {
        providerId,
        type: { in: [...BALANCE_ENTRY_TYPES] },
      },
      _sum: { amount: true },
    }),
    tx.ledgerEntry.aggregate({
      where: {
        providerId,
        type: { in: [...FEE_ENTRY_TYPES] },
      },
      _sum: { amount: true },
    }),
    tx.payoutRequest.aggregate({
      where: {
        providerId,
        status: "PENDING",
      },
      _sum: { amount: true },
    }),
    tx.payoutRequest.aggregate({
      where: {
        providerId,
        status: "COMPLETED",
      },
      _sum: { amount: true },
    }),
    tx.invoice.aggregate({
      where: {
        providerId,
        status: "PAID",
        paymentMethod: { in: [...ONLINE_PAYMENT_METHODS] },
      },
      _sum: { amount: true },
    }),
    tx.invoice.aggregate({
      where: {
        providerId,
        status: "PAID",
        paymentMethod: { in: [...OFFLINE_PAYMENT_METHODS] },
      },
      _sum: { amount: true },
    }),
  ]);

  const ledgerNetBalance = balanceAgg._sum.amount ?? 0;
  const pendingPayout = pendingPayoutAgg._sum.amount ?? 0;

  return {
    availableBalance: ledgerNetBalance - pendingPayout,
    pendingPayout,
    totalOnlineRevenue: onlineRevenueAgg._sum.amount ?? 0,
    totalOfflineRevenue: offlineRevenueAgg._sum.amount ?? 0,
    totalPlatformFees: feeAgg._sum.amount ?? 0,
    totalWithdrawn: completedPayoutAgg._sum.amount ?? 0,
  };
}

export async function recordOnlineSettlementLedger(
  tx: LedgerDbClient,
  invoice: {
    id: string;
    invoiceNumber: string;
    providerId: string;
    amount: number;
  },
  feePercent: number
): Promise<{ feeAmount: number; netAmount: number }> {
  const feeAmount = Math.round((invoice.amount * feePercent) / 100);
  const netAmount = invoice.amount - feeAmount;

  const entries: Prisma.LedgerEntryCreateManyInput[] = [
    {
      providerId: invoice.providerId,
      invoiceId: invoice.id,
      type: "NET_PROVIDER_CREDIT",
      amount: netAmount,
      description: `Pendapatan bersih tagihan ${invoice.invoiceNumber} (setelah komisi ${feePercent}%)`,
    },
  ];

  if (feeAmount > 0) {
    entries.push({
      providerId: invoice.providerId,
      invoiceId: invoice.id,
      type: "PLATFORM_FEE",
      amount: feeAmount,
      description: `Komisi platform ${feePercent}% untuk tagihan ${invoice.invoiceNumber}`,
    });
  }

  await tx.ledgerEntry.createMany({ data: entries });

  return { feeAmount, netAmount };
}

export async function recordOnlineRefundLedger(
  tx: LedgerDbClient,
  invoice: {
    id: string;
    invoiceNumber: string;
    providerId: string;
    netProviderAmount: number;
    platformFeeAmount: number;
  }
): Promise<void> {
  const entries: Prisma.LedgerEntryCreateManyInput[] = [];

  if (invoice.netProviderAmount > 0) {
    entries.push({
      providerId: invoice.providerId,
      invoiceId: invoice.id,
      type: "REFUND_DEBIT_PROVIDER",
      amount: -invoice.netProviderAmount,
      description: `Pembalikan pendapatan bersih akibat refund tagihan ${invoice.invoiceNumber}`,
    });
  }

  if (invoice.platformFeeAmount > 0) {
    entries.push({
      providerId: invoice.providerId,
      invoiceId: invoice.id,
      type: "REFUND_REVERSAL_FEE",
      amount: -invoice.platformFeeAmount,
      description: `Pengembalian komisi platform akibat refund tagihan ${invoice.invoiceNumber}`,
    });
  }

  if (entries.length > 0) {
    await tx.ledgerEntry.createMany({ data: entries });
  }
}

export const ledgerService = {
  computeProviderBalances,
  recordOnlineSettlementLedger,
  recordOnlineRefundLedger,
};
