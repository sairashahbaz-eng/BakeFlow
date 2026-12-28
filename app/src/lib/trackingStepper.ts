import type {
  FulfillmentMode,
  OrderEventEntry,
  OrderStatus,
  PrivateOrderTrackingData,
} from "../../shared/orders.ts";

export type TrackingStepIcon =
  | "receipt"
  | "check"
  | "flame"
  | "package"
  | "truck"
  | "home";

export interface TrackingStepNode {
  key: OrderStatus;
  label: string;
  subtitle: string;
  icon: TrackingStepIcon;
  state: "completed" | "current" | "upcoming";
  timestamp: string | null;
}

export interface TrackingStepperModel {
  steps: TrackingStepNode[];
  currentStepIndex: number;
  progressPercent: number;
  isTerminalException: boolean;
  exceptionKind: "rejected" | "cancelled" | null;
  currentLabel: string;
}

interface StepBlueprint {
  key: OrderStatus;
  label: string;
  subtitle: string;
  icon: TrackingStepIcon;
}

const DELIVERY_BLUEPRINT: readonly StepBlueprint[] = [
  {
    key: "pending",
    label: "Order Placed",
    subtitle: "Received by the bakery",
    icon: "receipt",
  },
  {
    key: "confirmed",
    label: "Confirmed",
    subtitle: "Scheduled for baking",
    icon: "check",
  },
  {
    key: "preparing",
    label: "Baking",
    subtitle: "Freshly crafted in kitchen",
    icon: "flame",
  },
  {
    key: "ready",
    label: "Waiting for Rider",
    subtitle: "Packed and sealed",
    icon: "package",
  },
  {
    key: "out_for_delivery",
    label: "Dispatched",
    subtitle: "On the way to you",
    icon: "truck",
  },
  {
    key: "delivered",
    label: "Delivered",
    subtitle: "Handed over safely",
    icon: "home",
  },
] as const;

const PICKUP_BLUEPRINT: readonly StepBlueprint[] = [
  {
    key: "pending",
    label: "Order Placed",
    subtitle: "Received by the bakery",
    icon: "receipt",
  },
  {
    key: "confirmed",
    label: "Confirmed",
    subtitle: "Scheduled for baking",
    icon: "check",
  },
  {
    key: "preparing",
    label: "Baking",
    subtitle: "Freshly crafted in kitchen",
    icon: "flame",
  },
  {
    key: "ready",
    label: "Ready for Pickup",
    subtitle: "Waiting at the counter",
    icon: "package",
  },
  {
    key: "delivered",
    label: "Picked Up",
    subtitle: "Collected by customer",
    icon: "home",
  },
] as const;

function buildEventTimestampMap(
  events: readonly OrderEventEntry[]
): Map<string, string> {
  const map = new Map<string, string>();
  for (const evt of events) {
    if (!map.has(evt.status)) {
      map.set(evt.status, evt.occurredAt);
    }
  }
  return map;
}

/**
 * Map existing BakeFlow order statuses to a TCS-style route stepper model
 * without modifying backend contracts.
 */
export function buildTrackingStepper(
  status: OrderStatus,
  mode: FulfillmentMode,
  events: readonly OrderEventEntry[]
): TrackingStepperModel {
  const blueprint = mode === "pickup" ? PICKUP_BLUEPRINT : DELIVERY_BLUEPRINT;
  const timestamps = buildEventTimestampMap(events);
  const isTerminalException = status === "rejected" || status === "cancelled";
  const exceptionKind = isTerminalException ? status : null;

  let activeIdx = blueprint.findIndex((step) => step.key === status);

  if (isTerminalException) {
    // Preserve completed nodes up to the highest route step present in the event log
    let lastReached = 0;
    for (let i = 0; i < blueprint.length; i++) {
      if (timestamps.has(blueprint[i]!.key)) {
        lastReached = i;
      }
    }
    activeIdx = lastReached;
  } else if (activeIdx === -1) {
    // Handle edge case like out_for_delivery on a pickup record gracefully
    activeIdx = mode === "pickup" ? 3 : 0;
  }

  const maxIndex = Math.max(1, blueprint.length - 1);
  const progressPercent = isTerminalException
    ? Math.round((activeIdx / maxIndex) * 100)
    : Math.round((activeIdx / maxIndex) * 100);

  const steps: TrackingStepNode[] = blueprint.map((step, idx) => {
    let state: TrackingStepNode["state"] = "upcoming";
    if (isTerminalException) {
      state = idx <= activeIdx ? "completed" : "upcoming";
    } else if (status === "delivered") {
      state = "completed";
    } else if (idx < activeIdx) {
      state = "completed";
    } else if (idx === activeIdx) {
      state = "current";
    }

    return {
      ...step,
      state,
      timestamp: timestamps.get(step.key) ?? null,
    };
  });

  const currentLabel = isTerminalException
    ? status === "rejected"
      ? "Order Rejected"
      : "Order Cancelled"
    : blueprint[activeIdx]?.label ?? "Order Placed";

  return {
    steps,
    currentStepIndex: activeIdx,
    progressPercent,
    isTerminalException,
    exceptionKind,
    currentLabel,
  };
}

const DEMO_SEQUENCE: readonly OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "out_for_delivery",
  "delivered",
];

/**
 * Generate a realistic sample tracking order for interactive Demo Tracking previews.
 */
export function createDemoTrackingOrder(
  status: OrderStatus,
  mode: FulfillmentMode
): PrivateOrderTrackingData {
  const effectiveStatus: OrderStatus =
    mode === "pickup" && status === "out_for_delivery" ? "ready" : status;

  const sequence =
    mode === "pickup"
      ? DEMO_SEQUENCE.filter((s) => s !== "out_for_delivery")
      : DEMO_SEQUENCE;

  const endIdx = Math.max(0, sequence.indexOf(effectiveStatus));
  const baseTime = new Date("2026-12-28T09:00:00Z").getTime();

  const events: OrderEventEntry[] = sequence.slice(0, endIdx + 1).map((step, i) => ({
    id: `demo-ev-${step}`,
    status: step,
    actor: i === 0 ? "customer (demo)" : "bakery team (demo)",
    occurredAt: new Date(baseTime + i * 35 * 60 * 1000).toISOString(),
  }));

  const deliveryFee = mode === "delivery" ? 250 : 0;
  const subtotal = 3600;
  const total = subtotal + deliveryFee;
  const isPaid = effectiveStatus === "delivered";
  const verifiedPaid = isPaid ? total : effectiveStatus === "pending" ? 0 : 1800;
  const amountDue = total - verifiedPaid;
  const paymentStatus =
    verifiedPaid === 0 ? "unpaid" : amountDue === 0 ? "paid" : "partial";

  return {
    reference: mode === "pickup" ? "DEMO-PK-2048" : "DEMO-BF-1024",
    bakeryName: "Cocoa House Studio (Demo)",
    bakerySlug: "cocoa-house",
    bakeryPhone: "03001234567",
    status: effectiveStatus,
    mode,
    areaName: mode === "delivery" ? "Gulshan-e-Iqbal, Block 6" : null,
    serviceDate: "2026-12-29",
    slot: "16-19",
    method: "transfer",
    deliveryFee,
    total,
    advance: 1800,
    verifiedPaid,
    amountDue,
    paymentStatus,
    items: [
      {
        id: "demo-item-1",
        variantId: null,
        label: "2 lb Belgian Fudge Cake (Demo)",
        unitPrice: 2800,
        qty: 1,
      },
      {
        id: "demo-item-2",
        variantId: null,
        label: "Assorted Cupcake Box (4 pcs)",
        unitPrice: 800,
        qty: 1,
      },
    ],
    events,
    payments:
      verifiedPaid > 0
        ? [
            {
              id: "demo-pay-1",
              bakeryId: "demo-bakery",
              orderId: "demo-order",
              method: "jazzcash",
              amount: verifiedPaid,
              proofId: null,
              status: "verified",
              createdAt: new Date(baseTime + 20 * 60 * 1000).toISOString(),
              reviewedAt: new Date(baseTime + 30 * 60 * 1000).toISOString(),
            },
          ]
        : [],
  };
}
