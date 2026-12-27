export interface InvoiceChargeInput {
  id: string;
  invoiceNumber: string;
  amount: number;
  expiresAt: Date;
}

export interface ChargeResult {
  gatewayProvider: string;
  externalReference: string;
  paymentPayload: Record<string, unknown>;
}

export interface GatewayStatusResult {
  externalReference: string;
  status: "PENDING" | "PAID" | "FAILED" | "EXPIRED";
  raw?: Record<string, unknown>;
}

export interface RefundResult {
  refundReference: string;
  status: "REFUNDED" | "PENDING" | "FAILED";
  amount: number;
  raw?: Record<string, unknown>;
}

export interface PaymentGatewayAdapter {
  readonly providerName: string;
  createCharge(
    invoice: InvoiceChargeInput,
    method: string
  ): Promise<ChargeResult>;
  getStatus(externalRef: string): Promise<GatewayStatusResult>;
  refund(
    externalRef: string,
    amount: number,
    reason: string
  ): Promise<RefundResult>;
  verifyWebhookSignature(rawBody: Buffer | string, signature: string): boolean;
  signWebhookPayload?(rawBody: string): string;
}
