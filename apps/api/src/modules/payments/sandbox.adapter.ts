import crypto from "crypto";
import QRCode from "qrcode";
import { env } from "../../config/env";
import { AppError } from "../../lib/response";
import type {
  ChargeResult,
  GatewayStatusResult,
  InvoiceChargeInput,
  PaymentGatewayAdapter,
  RefundResult,
} from "./adapter";

const VA_BANK_META: Record<string, { prefix: string; bankName: string }> = {
  VA_BCA: { prefix: "880801", bankName: "BCA" },
  VA_BRI: { prefix: "880802", bankName: "BRI" },
  VA_BNI: { prefix: "880803", bankName: "BNI" },
  VA_MANDIRI: { prefix: "880804", bankName: "Mandiri" },
};

const EWALLET_LABELS: Record<string, string> = {
  EWALLET_GOPAY: "GoPay",
  EWALLET_DANA: "DANA",
  EWALLET_OVO: "OVO",
  EWALLET_SHOPEEPAY: "ShopeePay",
};

function generateNumericDigits(seed: string, length: number): string {
  const digest = crypto.createHash("sha256").update(seed).digest();
  let digits = "";
  for (let i = 0; i < length; i++) {
    digits += String(digest[i % digest.length] % 10);
  }
  return digits;
}

function buildQrisPayload(invoice: InvoiceChargeInput): string {
  const amountStr = String(Math.round(invoice.amount));
  const amountLen = String(amountStr.length).padStart(2, "0");
  const ref = invoice.invoiceNumber.replace(/[^A-Z0-9]/gi, "").slice(0, 20);
  const refLen = String(ref.length).padStart(2, "0");
  return `00020101021226340014ID.TERAKOYA.QR02${refLen}${ref}52048299530336054${amountLen}${amountStr}5802ID5908TERAKOYA6007JAKARTA6304SBX1`;
}

export class SandboxPaymentAdapter implements PaymentGatewayAdapter {
  public readonly providerName = "sandbox";
  private readonly webhookSecret?: string;

  constructor(webhookSecret?: string) {
    this.webhookSecret = webhookSecret;
  }

  private getSecret(): string {
    return this.webhookSecret ?? env.SANDBOX_WEBHOOK_SECRET;
  }

  async createCharge(
    invoice: InvoiceChargeInput,
    method: string
  ): Promise<ChargeResult> {
    const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
    const externalReference = `SBX-${method}-${invoice.invoiceNumber}-${suffix}`;

    if (method in VA_BANK_META) {
      const meta = VA_BANK_META[method];
      const vaDigits = generateNumericDigits(
        `${invoice.id}:${method}:${externalReference}`,
        10
      );
      const virtualAccountNumber = `${meta.prefix}${vaDigits}`;
      return {
        gatewayProvider: this.providerName,
        externalReference,
        paymentPayload: {
          method,
          channel: "VIRTUAL_ACCOUNT",
          bankName: meta.bankName,
          virtualAccountNumber,
          amount: invoice.amount,
          expiresAt: invoice.expiresAt.toISOString(),
          instructions: [
            `Buka aplikasi mobile banking atau ATM ${meta.bankName}.`,
            "Pilih menu Transfer ke Virtual Account.",
            `Masukkan nomor Virtual Account ${virtualAccountNumber}.`,
            "Periksa nominal tagihan dan konfirmasi pembayaran.",
          ],
        },
      };
    }

    if (method === "QRIS") {
      const qrisPayload = buildQrisPayload(invoice);
      const qrSvg = await QRCode.toString(qrisPayload, {
        type: "svg",
        margin: 1,
        width: 240,
      });
      const qrSvgDataUrl = `data:image/svg+xml;base64,${Buffer.from(
        qrSvg,
        "utf8"
      ).toString("base64")}`;

      return {
        gatewayProvider: this.providerName,
        externalReference,
        paymentPayload: {
          method,
          channel: "QRIS",
          qrisPayload,
          qrSvg,
          qrSvgDataUrl,
          amount: invoice.amount,
          expiresAt: invoice.expiresAt.toISOString(),
          instructions: [
            "Buka aplikasi e-wallet atau mobile banking yang mendukung QRIS.",
            "Pindai kode QR di layar ini.",
            "Periksa nama merchant Terakoya dan nominal pembayaran.",
            "Selesaikan transaksi sebelum batas waktu berakhir.",
          ],
        },
      };
    }

    if (method in EWALLET_LABELS) {
      const walletLabel = EWALLET_LABELS[method];
      const checkoutReference = `CHK-${suffix}-${invoice.invoiceNumber}`;
      return {
        gatewayProvider: this.providerName,
        externalReference,
        paymentPayload: {
          method,
          channel: "EWALLET",
          walletProvider: walletLabel,
          checkoutReference,
          checkoutUrl: `https://sandbox.terakoya.local/pay/${encodeURIComponent(
            externalReference
          )}`,
          amount: invoice.amount,
          expiresAt: invoice.expiresAt.toISOString(),
          instructions: [
            `Lanjutkan ke halaman konfirmasi ${walletLabel}.`,
            "Periksa nominal tagihan dan otorisasi pembayaran di aplikasi Anda.",
            "Pada mode sandbox, gunakan tombol simulasi untuk menguji hasil pembayaran.",
          ],
        },
      };
    }

    throw new AppError(
      "INVALID_PAYMENT_METHOD",
      `Metode pembayaran online tidak dikenali: ${method}`,
      400
    );
  }

  async getStatus(externalRef: string): Promise<GatewayStatusResult> {
    return {
      externalReference: externalRef,
      status: "PENDING",
      raw: { sandbox: true },
    };
  }

  async refund(
    externalRef: string,
    amount: number,
    reason: string
  ): Promise<RefundResult> {
    const token = crypto.randomBytes(3).toString("hex").toUpperCase();
    return {
      refundReference: `SBX-RFD-${Date.now()}-${token}`,
      status: "REFUNDED",
      amount,
      raw: {
        sandbox: true,
        externalReference: externalRef,
        reason,
      },
    };
  }

  signWebhookPayload(rawBody: string): string {
    return crypto
      .createHmac("sha256", this.getSecret())
      .update(rawBody, "utf8")
      .digest("hex");
  }

  verifyWebhookSignature(
    rawBody: Buffer | string,
    signature: string
  ): boolean {
    if (!signature || typeof signature !== "string") {
      return false;
    }
    const normalized = signature.trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(normalized)) {
      return false;
    }

    const expectedHex = crypto
      .createHmac("sha256", this.getSecret())
      .update(rawBody)
      .digest("hex");

    const expectedBuf = Buffer.from(expectedHex, "hex");
    const receivedBuf = Buffer.from(normalized, "hex");
    if (expectedBuf.length !== receivedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(expectedBuf, receivedBuf);
  }
}

export const sandboxPaymentAdapter = new SandboxPaymentAdapter();

export function getPaymentGatewayAdapter(
  provider?: string
): PaymentGatewayAdapter {
  const target = (provider ?? env.PAYMENT_GATEWAY).toLowerCase();
  if (target === "sandbox") {
    return sandboxPaymentAdapter;
  }
  throw new AppError(
    "PAYMENT_GATEWAY_UNSUPPORTED",
    `Payment gateway "${target}" belum didukung.`,
    404
  );
}
