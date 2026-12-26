import type { BookingRecord } from "@/lib/bookingTypes";
import { officeSales, type OfficeSeat } from "@/lib/officeSeats";

/** People who bought at the office, in the shape of the trip's passenger list. */
export function officePeople(office: OfficeSeat[], tripId: string) {
  return officeSales(office).map((sale) => ({
    bookingId: sale.code,
    tripId,
    name: sale.name ?? "Passenger",
    phone: sale.phone ?? undefined,
    seats: sale.seats,
    seatNumbers: sale.seatNumbers,
    boardingStopId: sale.boardingStopId,
    journeyDestination: sale.getsOff ?? undefined,
    status: "Confirmed",
    paymentMode: "full_upfront",
    fareStatus: sale.cashTakenAt ? "cash_collected" : sale.toPay > 0 ? "unpaid" : "paid",
    fare: sale.toPay,
    boardedAt: sale.boardedAt,
    office: true as const,
  })) as (BookingRecord & { seatNumbers: string[]; boardingStopId: string | null; boardedAt: string | null; office: true })[];
}
