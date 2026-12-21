import type { BookingFeeStatus, FareStatus, PaymentMethod } from "@/lib/paymentTypes";
import type { JourneyDirection } from "@/lib/journeyDirection";

export type JourneyStatus =
  | "Booked"
  | "Confirmed"
  | "Boarding"
  | "Departed"
  | "Arrived"
  | "Completed"
  | "Cancelled"
  | "Expired"
  | string;

// Legacy single payment field. New code should prefer bookingFeeStatus /
// fareStatus, which are tracked independently — see lib/paymentTypes.ts.
export type PaymentStatus =
  | "Pending"
  | "Payment Confirmed"
  | "Failed"
  | string;

export type BookingRecord = {
  bookingId?: string;
  tripId?: string;
  name?: string;
  phone?: string;
  email?: string;
  studentId?: string;
  destination?: string;
  travelDate?: string;
  seats?: number;
  pickup?: string;
  location?: string;
  bookingType?: string;
  fare?: number;
  routeId?: string;
  operatorId?: string;
  // Visitor transfers: paid in full up front, then the partner accepts.
  paymentMode?: "standard" | "full_upfront";
  partnerStatus?: "pending" | "accepted" | "declined" | "timed_out";
  pickupAt?: string;
  flightNumber?: string;
  universityId?: string;
  districtPickupPointId?: string;
  universityPickupPointId?: string;
  journeyDirection?: JourneyDirection;
  homeDistrict?: string;
  journeyOrigin?: string;
  journeyDestination?: string;
  referralCode?: string;
  ambassadorId?: string;
  referralSource?: string;
  commissionAmount?: number;
  referralStatus?: string;

  // Journey status only
  status?: JourneyStatus;

  // Payment status is independent from journey status
  paymentStatus?: PaymentStatus;
  paymentConfirmedAt?: string;
  receiptNumber?: string;
  /** Random code behind the ticket link /t/<code> and its QR. */
  ticketCode?: string;
  receiptSent?: boolean;
  paymentNotes?: string;

  // Booking fee (compulsory, confirms the seat) — independent of fare.
  bookingFeeAmount?: number;
  bookingFeeStatus?: BookingFeeStatus;
  bookingFeePaidAt?: string;
  bookingExpiresAt?: string;
  departureId?: string;

  // Transport fare (optional online payment, or cash) — independent of the booking fee.
  fareStatus?: FareStatus;
  farePaymentMethod?: PaymentMethod;
  farePaidAt?: string;
  fareCashCollectedBy?: string;
  fareCashCollectedAt?: string;

  createdAt?: string;
  updatedAt?: string;
  timestamp?: unknown;
};

