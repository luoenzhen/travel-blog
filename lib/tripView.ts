import { differenceInCalendarDays, format, isSameDay, startOfMinute } from 'date-fns';
import type { Trip, DayPlan } from '@/types';

export function tripGroup(trip: Trip, now: Date) {
    if (trip.archived) return 'Archived';
    if (differenceInCalendarDays(trip.startDate.toDate(), now) > 0) return 'Upcoming';
    return differenceInCalendarDays(trip.endDate.toDate(), now) < 0 ? 'Completed' : 'Travelling';
}

export function bookings(trip: Trip) {
    const transport = new Map((trip.transportation || []).map(t => [t.id, t]));
    const stays = new Map((trip.stays || []).map(s => [s.id, s]));
    for (const day of trip.days || []) {
        for (const t of day.transportation || []) if (!transport.has(t.id)) transport.set(t.id, t);
        if (day.accommodation && !stays.has(day.accommodation.id)) stays.set(day.accommodation.id, day.accommodation);
    }
    return {
        transport: [...transport.values()].sort((a, b) => a.departureTime.toMillis() - b.departureTime.toMillis()),
        stays: [...stays.values()].sort((a, b) => (a.checkInDate || '').localeCompare(b.checkInDate || ''))
    };
}

export function todayPlan(trip: Trip, day: DayPlan, now: Date) {
    const date = format(now, 'yyyy-MM-dd');
    const { stays, transport } = bookings(trip);
    const events: { time: Date; name: string; place?: string; reference?: string }[] = [];
    function schedule(clock: string, name: string, place?: string, reference?: string) {
        const match = clock?.trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
        if (!match) return;
        const hour = match[3] ? Number(match[1]) % 12 + (/pm/i.test(match[3]) ? 12 : 0) : Number(match[1]);
        if (hour > 23 || Number(match[2]) > 59 || (match[3] && (Number(match[1]) < 1 || Number(match[1]) > 12))) return;
        const time = new Date(now);
        time.setHours(hour, Number(match[2]), 0, 0);
        events.push({ time, name, place, reference });
    }
    for (const a of day.activities || []) schedule(a.startTime, a.name, a.location?.address || a.location?.name, a.bookingConfirmation);
    for (const t of transport) {
        const time = t.departureTime.toDate();
        if (isSameDay(time, now)) events.push({
            time, name: [t.airline, t.flightNumber, 'to', t.arrivalAirport || t.arrivalAirportCode].filter(Boolean).join(' '),
            place: t.departureAirport || t.departureAirportCode, reference: t.bookingReference
        });
    }
    for (const stay of stays) {
        if (stay.checkInDate === date) schedule(stay.checkInTime, 'Check in · ' + stay.name, stay.address, stay.bookingConfirmation);
        if (stay.checkOutDate === date) schedule(stay.checkOutTime, 'Check out · ' + stay.name, stay.address, stay.bookingConfirmation);
    }
    const minute = startOfMinute(now);
    const next = events.sort((a, b) => +a.time - +b.time).find(e => e.time >= minute);
    const tonight = stays.find(s => s.checkInDate && s.checkOutDate && s.checkInDate <= date && date < s.checkOutDate);
    const costs: Record<string, number> = {};
    for (const item of [...(day.activities || []), ...transport.filter(t => isSameDay(t.departureTime.toDate(), now)),
        ...stays.filter(s => s.checkInDate === date)]) {
        if (!item.cost) continue;
        const currency = item.currency || trip.budget?.currency || 'USD';
        costs[currency] = (costs[currency] || 0) + item.cost;
    }
    return { next, tonight, costs };
}
