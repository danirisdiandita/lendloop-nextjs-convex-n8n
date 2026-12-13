import { v, type Infer, type VLiteral, type VUnion } from "convex/values";

// The single source of truth for every fixed set of values. The schema, the
// function validators, the HTTP boundary and the UI all import from here.

function literals<const T extends readonly [string, ...string[]]>(values: T) {
  return v.union(...values.map((value) => v.literal(value))) as VUnion<
    T[number],
    VLiteral<T[number]>[]
  >;
}

export const ROLES = ["user", "admin"] as const;
export const vRole = literals(ROLES);
export type Role = Infer<typeof vRole>;

export const CATEGORIES = [
  "power_tools",
  "hand_tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "other",
] as const;
export const vCategory = literals(CATEGORIES);
export type Category = Infer<typeof vCategory>;

export const CONDITIONS = ["new", "good", "fair", "worn"] as const;
export const vCondition = literals(CONDITIONS);
export type Condition = Infer<typeof vCondition>;

export const LOAN_STATUSES = ["pending", "approved", "declined", "cancelled", "returned"] as const;
export const vLoanStatus = literals(LOAN_STATUSES);
export type LoanStatus = Infer<typeof vLoanStatus>;

export const AVAILABILITIES = ["available", "requested", "on_loan"] as const;
export const vAvailability = literals(AVAILABILITIES);
export type Availability = Infer<typeof vAvailability>;

export const AUTOMATION_KINDS = ["request_notification", "overdue_reminder"] as const;
export const vAutomationKind = literals(AUTOMATION_KINDS);
export type AutomationKind = Infer<typeof vAutomationKind>;

export const AUTOMATION_STATUSES = ["sent", "failed"] as const;
export const vAutomationStatus = literals(AUTOMATION_STATUSES);
export type AutomationStatus = Infer<typeof vAutomationStatus>;

export const CATEGORY_LABELS: Record<Category, string> = {
  power_tools: "Power tools",
  hand_tools: "Hand tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  cleaning: "Cleaning",
  other: "Other",
};

export const CONDITION_LABELS: Record<Condition, string> = {
  new: "New",
  good: "Good",
  fair: "Fair",
  worn: "Worn",
};

export const LOAN_STATUS_LABELS: Record<LoanStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  declined: "Declined",
  cancelled: "Cancelled",
  returned: "Returned",
};

export const AVAILABILITY_LABELS: Record<Availability, string> = {
  available: "Available",
  requested: "Requested",
  on_loan: "On loan",
};

export const LIMITS = {
  toolNameMax: 80,
  toolDescriptionMax: 500,
  loanDaysMax: 30,
} as const;
