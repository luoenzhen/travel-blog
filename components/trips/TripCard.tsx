'use client';

import Image from 'next/image';
import { format, differenceInCalendarDays } from 'date-fns';
import { Ellipsis, Lock, MapPin, Mountain } from 'lucide-react';
import type { Trip } from '@/types';
import { useTripStore } from '@/store/tripStore';

interface TripCardProps {
    trip: Trip;
    now: Date;
    onClick: () => void;
    onEdit: () => void;
    onDelete: () => void;
    onToggleLock: () => void;
}

export default function TripCard({ trip, now, onClick, onEdit, onDelete, onToggleLock }: TripCardProps) {
    const start = trip.startDate.toDate();
    const end = trip.endDate.toDate();
    const days = differenceInCalendarDays(end, start) + 1;
    const until = differenceInCalendarDays(start, now);
    const cover = trip.coverPhoto || trip.days?.flatMap(d => d.photos || []).find(p => p.type === 'image')?.url
        || trip.days?.flatMap(d => d.activities || []).find(a => a.imageUrl)?.imageUrl;
    const spent = Object.values(trip.budget?.actualSpending || {}).reduce((sum, amount) => sum + amount, 0);
    const limit = trip.budget?.totalBudget;
    const update = useTripStore(state => state.updateTripDetails);

    return (
        <article className="relative rounded-2xl shadow-sm bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 hover:shadow-md transition-shadow">
            <button className="w-full text-left rounded-2xl overflow-hidden block" onClick={onClick}>
                <div className="relative h-36 bg-gradient-to-br from-sky-600 via-cyan-700 to-teal-900 text-white">
                    {cover ? <Image src={cover} fill unoptimized alt="" className="object-cover" />
                        : <Mountain size={148} strokeWidth={1} className="absolute right-5 top-4 opacity-20" />}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent flex flex-col justify-end items-start p-4">
                        <span className="absolute top-3 left-3 bg-white text-slate-900 rounded-full text-xs font-semibold px-3 py-1.5">
                            {until > 0 ? (until === 1 ? 'Tomorrow' : 'In ' + until + ' days') : until + days > 0 ? 'Day ' + (1 - until) + ' of ' + days : days === 1 ? '1 day' : days + ' days'}
                        </span>
                        <span className="font-bold text-xl line-clamp-1">{trip.title}</span>
                        <span className="flex items-center gap-1 text-sm"><MapPin size={14} />{trip.destination}</span>
                    </div>
                </div>
                <div className="p-4 text-sm">
                    <div className="flex justify-between items-center font-medium">
                        {days === 1 ? format(start, 'd MMM yyyy') : format(start, 'd MMM') + ' – ' + format(end, 'd MMM yyyy')}
                        {trip.isLocked && <Lock size={16} aria-label="Locked" />}
                    </div>
                    {limit > 0 && <div className="mt-3 text-xs">
                        {trip.budget.currency} {spent.toLocaleString()} of {limit.toLocaleString()} spent
                        <div className="mt-2 h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full">
                            <div className={spent > limit ? 'bg-orange-500 h-full rounded-full' : 'bg-teal-500 h-full rounded-full'} style={{ width: Math.min(100, spent / limit * 100) + '%' }} />
                        </div>
                    </div>}
                </div>
            </button>
            <details className="absolute top-2 right-2 z-10" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}
                onKeyDown={e => { if (e.key === 'Escape') e.currentTarget.open = false; }}>
                <summary aria-label={'Actions for ' + trip.title} className="list-none cursor-pointer bg-black/50 text-white p-3 rounded-full"><Ellipsis size={20} /></summary>
                <div className="absolute top-12 right-0 w-44 rounded-xl bg-white dark:bg-gray-900 shadow-xl border dark:border-gray-700 p-1 grid [&>button]:p-3 [&>button]:text-left [&>button:hover]:bg-sky-100 dark:[&>button:hover]:bg-gray-700"
                    onClick={e => e.currentTarget.closest('details')?.removeAttribute('open')}>
                    {!trip.isLocked && <button onClick={onEdit}>Edit trip</button>}
                    <button onClick={onToggleLock}>{trip.isLocked ? 'Unlock' : 'Lock'}</button>
                    {!trip.isLocked && <>
                        <button onClick={() => update(trip.id, { archived: !trip.archived }).catch(() => alert('Could not update this trip.'))}>{trip.archived ? 'Restore' : 'Archive'}</button>
                        <button className="text-red-600" onClick={onDelete}>Delete trip</button>
                    </>}
                </div>
            </details>
        </article>
    );
}
