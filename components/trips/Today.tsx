import { format } from 'date-fns';
import { Navigation } from 'lucide-react';
import type { Trip, DayPlan } from '@/types';
import { todayPlan } from '@/lib/tripView';

export default function Today({ trip, day, now }: { trip: Trip; day: DayPlan; now: Date }) {
    const { next, tonight, costs } = todayPlan(trip, day, now);
    const minutes = next ? Math.max(0, Math.ceil((+next.time - +now) / 60000)) : 0;
    const directions = (place: string) => (
        <a href={'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(place)}
            target="_blank" rel="noreferrer" className="inline-flex gap-2 items-center underline underline-offset-4 py-2">
            <Navigation size={15} />{place}
        </a>
    );
    return (
        <section aria-label="Today" className="rounded-2xl bg-gradient-to-br from-sky-900 to-teal-800 text-white p-5 space-y-3 text-sm">
            <div className="flex justify-between flex-wrap gap-1 text-sky-100">
                <strong>Today · {format(now, 'EEE d MMM')}</strong>
                {day.weather && <span>{day.weather.temp}°C · {day.weather.condition}</span>}
            </div>
            {next ? <div>
                <p className="text-teal-200 font-semibold">Up next · {format(next.time, 'HH:mm')} · {minutes ? 'in ' + (minutes >= 60 ? Math.floor(minutes / 60) + 'h ' : '') + minutes % 60 + 'm' : 'now'}</p>
                <h2 className="text-xl font-bold">{next.name}</h2>
                {next.place && directions(next.place)}
                {next.reference && <p>Booking · {next.reference}</p>}
            </div> : <p>No more timed events today</p>}
            {tonight && <div className="border-t border-white/20 pt-3">
                <strong>Tonight · {tonight.name}</strong>
                {tonight.address && <div>{directions(tonight.address)}</div>}
                {tonight.bookingConfirmation && <p>Booking · {tonight.bookingConfirmation}</p>}
            </div>}
            <div className="flex justify-between flex-wrap gap-1 text-xs text-sky-100">
                <span>Device time · {format(now, 'HH:mm')}</span>
                <span>Scheduled costs · {Object.entries(costs).map(([code, value]) => code + ' ' + value.toLocaleString()).join(' + ') || '0'}</span>
            </div>
        </section>
    );
}
