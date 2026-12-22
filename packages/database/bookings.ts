import { sql } from "./neon";

export interface Booking {
  id: string;
  zoom_meeting_id?: string;
  calendar_event_id?: string;
  client_first_name: string;
  client_last_name: string;
  client_email: string;
  client_phone?: string;
  service_id: string;
  service_title: string;
  start_time: Date;
  duration_minutes: number;
  timezone: string;
  format: "online" | "in-person";
  stripe_payment_intent_id?: string;
  amount: number;
  currency: string;
  status: "confirmed" | "rescheduled" | "cancelled";
  notes?: string;
  created_at: Date;
  updated_at: Date;
}

export interface CreateBookingInput {
  id: string;
  zoomMeetingId?: string;
  calendarEventId?: string;
  clientFirstName: string;
  clientLastName: string;
  clientEmail: string;
  clientPhone?: string;
  serviceId: string;
  serviceTitle: string;
  startTime: Date;
  durationMinutes: number;
  timezone: string;
  format: "online" | "in-person";
  stripePaymentIntentId?: string;
  amount: number;
  currency?: string;
  status?: "confirmed" | "rescheduled" | "cancelled";
  notes?: string;
}

type BookingFormat = Booking["format"];

// The shared scheduling schema stores concrete formats (zoom, google-meet, phone,
// in-person) via a check constraint. The web app only distinguishes online vs in-person,
// and online meetings are always Zoom.
function toDbFormat(format: BookingFormat): string {
  return format === "in-person" ? "in-person" : "zoom";
}

function fromDbRow(row: Record<string, unknown>): Booking {
  return {
    ...row,
    format: row.format === "in-person" ? "in-person" : "online",
  } as Booking;
}

export const bookings = {
  async save(data: CreateBookingInput): Promise<Booking> {
    const result = await sql`
      INSERT INTO bookings (
        id,
        zoom_meeting_id, calendar_event_id,
        client_first_name, client_last_name, client_email, client_phone,
        service_id, service_title,
        start_time, duration_minutes, timezone, format,
        stripe_payment_intent_id, amount, currency,
        status, notes,
        created_at, updated_at
      )
      VALUES (
        ${data.id},
        ${data.zoomMeetingId || null}, ${data.calendarEventId || null},
        ${data.clientFirstName}, ${data.clientLastName}, ${data.clientEmail}, ${data.clientPhone || null},
        ${data.serviceId}, ${data.serviceTitle},
        ${data.startTime}, ${data.durationMinutes}, ${data.timezone}, ${toDbFormat(data.format)},
        ${data.stripePaymentIntentId || null}, ${data.amount}, ${data.currency || "usd"},
        ${data.status || "confirmed"}, ${data.notes || null},
        NOW(), NOW()
      )
      RETURNING *
    `;

    if (result.length === 0) {
      throw new Error("Failed to create booking");
    }

    return fromDbRow(result[0]);
  },

  async findById(id: string): Promise<Booking | null> {
    const result = await sql`
      SELECT * FROM bookings WHERE id = ${id}
    `;
    return result.length > 0 ? fromDbRow(result[0]) : null;
  },

  async updateStatus(
    id: string,
    status: "confirmed" | "rescheduled" | "cancelled",
  ): Promise<Booking> {
    const result = await sql`
      UPDATE bookings
      SET status = ${status}, updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `;

    if (result.length === 0) {
      throw new Error("Booking not found");
    }

    return fromDbRow(result[0]);
  },

  async updateTime(
    id: string,
    startTime: Date,
    durationMinutes?: number,
  ): Promise<Booking> {
    const result =
      durationMinutes !== undefined
        ? await sql`
          UPDATE bookings
          SET start_time = ${startTime}, duration_minutes = ${durationMinutes},
              status = 'rescheduled', updated_at = NOW()
          WHERE id = ${id}
          RETURNING *
        `
        : await sql`
          UPDATE bookings
          SET start_time = ${startTime}, status = 'rescheduled', updated_at = NOW()
          WHERE id = ${id}
          RETURNING *
        `;

    if (result.length === 0) {
      throw new Error("Booking not found");
    }

    return fromDbRow(result[0]);
  },

  async findByPaymentIntent(paymentIntentId: string): Promise<Booking | null> {
    const result = await sql`
      SELECT * FROM bookings WHERE stripe_payment_intent_id = ${paymentIntentId}
    `;
    return result.length > 0 ? fromDbRow(result[0]) : null;
  },

  async findFreeByEmail(email: string, serviceId: string): Promise<Booking | null> {
    const result = await sql`
      SELECT * FROM bookings
      WHERE client_email = ${email}
        AND service_id = ${serviceId}
        AND amount = 0
        AND status != 'cancelled'
      LIMIT 1
    `;
    return result.length > 0 ? fromDbRow(result[0]) : null;
  },
};

export const saveBooking = bookings.save;
export const getBookingById = bookings.findById;
export const updateBookingStatus = bookings.updateStatus;
export const updateBookingTime = bookings.updateTime;
export const getBookingByPaymentIntent = bookings.findByPaymentIntent;
export const getFreeBookingByEmail = bookings.findFreeByEmail;
