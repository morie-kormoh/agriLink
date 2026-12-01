import { useTranslations } from "next-intl";
import type { OrderStatus } from "@agrilink/db";
import { StatusBadge } from "@agrilink/ui/components/blocks";

const TONE: Record<
  OrderStatus,
  "success" | "warning" | "destructive" | "info" | "muted" | "secondary"
> = {
  PENDING_PAYMENT: "warning",
  PLACED: "info",
  PAID: "info",
  PREPARING: "info",
  READY: "success",
  COMPLETED: "success",
  CANCELLED: "muted",
  EXPIRED: "muted",
  REFUNDED: "secondary",
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const t = useTranslations("market.status");
  return <StatusBadge tone={TONE[status]}>{t(status)}</StatusBadge>;
}
