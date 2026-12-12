'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTripStore } from '@/store/tripStore';
import { useAuthStore } from '@/store/authStore';
import { tripGroup } from '@/lib/tripView';
import { Search } from 'lucide-react';
import TripCard from '@/components/trips/TripCard';
import CreateTripModal from '@/components/trips/CreateTripModal';
import ConfirmationModal from '@/components/ui/ConfirmationModal';

export default function TripsPage() {
    const router = useRouter();
    const { trips, fetchTrips, loading, removeTrip, toggleTripLock, importTrip, error: tripError } = useTripStore();
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [tripToDelete, setTripToDelete] = useState<string | null>(null);
    const [isClient, setIsClient] = useState(false);

    const { user, loading: authLoading } = useAuthStore();
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState('All');
    const [editing, setEditing] = useState('');
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const timer = setInterval(() => setNow(new Date()), 60000);
        return () => clearInterval(timer);
    }, []);
    const groups = ['Travelling', 'Upcoming', 'Completed', 'Archived'];
    const visible = trips.filter(trip =>
        (filter === 'All' ? !trip.archived : tripGroup(trip, now) === filter) &&
        (trip.title + ' ' + trip.destination).toLowerCase().includes(search.trim().toLowerCase())
    );

    useEffect(() => {
        setIsClient(true);
        if (isClient && !authLoading) {
            fetchTrips();
        }
    }, [fetchTrips, isClient, user, authLoading]);

    if (!isClient || authLoading) return null; // Avoid hydration mismatch for local storage

    return (
        <div
            className="min-h-screen bg-gray-50 dark:bg-gray-900 pb-20"
            style={{ paddingTop: 'calc(env(safe-area-inset-top) + 5.5rem)' }}
        >
            <div className="container mx-auto px-4 py-4 sm:py-8">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-display font-bold text-gray-900 dark:text-white">My Trips</h1>
                        <p className="text-sm sm:text-base text-gray-500 dark:text-gray-400">{user ? 'Your travel plans' : 'Guest mode · Saved on this device'}</p>
                    </div>
                    <div className="flex gap-2 sm:gap-4 w-full sm:w-auto">
                        <input
                            type="file"
                            id="import-trip-file"
                            className="hidden"
                            accept=".json"
                            onChange={async (e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;

                                try {
                                    const text = await file.text();
                                    const tripData = JSON.parse(text);

                                    // Basic validation
                                    if (!tripData.title || !tripData.startDate || !tripData.endDate) {
                                        throw new Error("Invalid trip file format");
                                    }

                                    await importTrip(tripData);
                                    e.target.value = ''; // Reset input
                                    const error = useTripStore.getState().error;
                                    if (error) throw new Error(error);
                                    setSearch('');
                                    setFilter('All');
                                    alert('Trip imported successfully!');
                                } catch (error: unknown) {
                                    console.error('Import error:', error);
                                    alert('Failed to import trip: ' + (error as Error).message);
                                }
                            }}
                        />
                        <button
                            onClick={() => document.getElementById('import-trip-file')?.click()}
                            className="btn btn-secondary flex-1 sm:flex-none"
                        >
                            <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                            </svg>
                            <span className="inline sm:inline">Import</span>
                        </button>
                        <button
                            onClick={() => setIsModalOpen(true)}
                            className="btn btn-primary flex-1 sm:flex-none"
                        >
                            <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                            </svg>
                            <span className="inline sm:inline">New Trip</span>
                        </button>
                    </div>
                </div>

                {tripError && (
                    <div className="mb-6 animate-slide-up">
                        <div className="bg-red-50 dark:bg-red-900/30 border border-red-100 dark:border-red-800 rounded-2xl p-4 flex items-center gap-4">
                            <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-900 flex items-center justify-center flex-shrink-0">
                                <svg className="w-5 h-5 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                                </svg>
                            </div>
                            <div className="flex-1">
                                <h3 className="text-sm font-bold text-red-800 dark:text-red-200">Connection Error</h3>
                                <p className="text-xs text-red-600 dark:text-red-400 mt-0.5">{tripError}</p>
                            </div>
                            <button
                                onClick={() => useTripStore.getState().fetchTrips()}
                                className="btn-danger-soft"
                            >
                                Retry
                            </button>
                        </div>
                    </div>
                )}

                {loading ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-pulse">
                        {[1, 2, 3].map((i) => (
                            <div key={i} className="h-48 bg-gray-200 dark:bg-gray-800 rounded-2xl"></div>
                        ))}
                    </div>
                ) : trips.length > 0 ? (
                    <div className="space-y-7">
                        <div className="flex gap-2">
                            <label className="flex items-center gap-2 px-3 rounded-xl border dark:border-gray-700 bg-white dark:bg-gray-800 flex-1 min-w-0">
                                <Search size={18} className="text-gray-500 shrink-0" />
                                <input type="search" aria-label="Search trips" placeholder="Trip or destination" className="w-full min-w-0 bg-transparent py-3" value={search} onChange={e => setSearch(e.target.value)} />
                            </label>
                            <select aria-label="Filter trips" className="rounded-xl border dark:border-gray-700 dark:bg-gray-800 px-2 text-sm" value={filter} onChange={e => setFilter(e.target.value)}>
                                <option value="All">All trips</option>
                                {groups.map(group => <option key={group}>{group}</option>)}
                            </select>
                        </div>
                        {!visible.length && <p>No trips here. <button className="text-primary-600 underline" onClick={() => { setSearch(''); setFilter(filter === 'All' && trips.every(t => t.archived) ? 'Archived' : 'All'); }}>Change view</button></p>}
                        {groups.map(group => {
                            const items = visible.filter(t => tripGroup(t, now) === group)
                                .sort((a,b) => (group === 'Upcoming' ? 1 : -1) * (a.startDate.toMillis() - b.startDate.toMillis()));
                            return items.length > 0 && <section key={group}>
                                <h2 className="mb-3 text-lg font-bold">{group} <span className="text-sm text-gray-500">{items.length}</span></h2>
                                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
                                    {items.map(trip => <TripCard key={trip.id} trip={trip} now={now}
                                        onClick={() => router.push('/trips/details?id=' + encodeURIComponent(trip.id))}
                                        onEdit={() => setEditing(trip.id)}
                                        onDelete={() => setTripToDelete(trip.id)}
                                        onToggleLock={() => toggleTripLock(trip.id)} />)}
                                </div>
                            </section>;
                        })}
                    </div>
                ) : (
                    <div className="bg-white dark:bg-gray-800 rounded-2xl p-12 text-center shadow-lg border border-gray-100 dark:border-gray-700 animate-fade-in">
                        <button
                            onClick={() => setIsModalOpen(true)}
                            aria-label="Create trip" className="w-20 h-20 bg-primary-100 dark:bg-primary-900 rounded-full flex items-center justify-center mx-auto mb-4 hover:bg-primary-200 dark:hover:bg-primary-800 transition-colors cursor-pointer"
                        >
                            <svg className="w-10 h-10 text-primary-600 dark:text-primary-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                            </svg>
                        </button>
                        <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-2">No trips yet</h2>
                        <p className="text-gray-500 dark:text-gray-400 mb-6 max-w-sm mx-auto">
                            Start planning your next adventure by creating a detailed itinerary with flights, hotels, and activities.
                        </p>
                        <button
                            onClick={() => setIsModalOpen(true)}
                            className="px-6 py-3 bg-gradient-to-r from-primary-500 to-primary-600 text-white rounded-xl font-semibold shadow-lg hover:shadow-xl hover:scale-105 transition-all"
                        >
                            Create Your First Trip
                        </button>
                    </div>
                )}

                {editing && <CreateTripModal isOpen tripToEdit={trips.find(t => t.id === editing)} onClose={() => setEditing('')} />}
                <CreateTripModal
                    isOpen={isModalOpen}
                    onClose={() => setIsModalOpen(false)}
                />

                <ConfirmationModal
                    isOpen={!!tripToDelete}
                    onClose={() => setTripToDelete(null)}
                    onConfirm={async () => {
                        if (tripToDelete) {
                            await removeTrip(tripToDelete);
                        }
                    }}
                    title="Delete Trip"
                    message={'Delete “' + (trips.find(t => t.id === tripToDelete)?.title || 'this trip') + '” and its itinerary? This cannot be undone.'}
                    confirmText="Delete Trip"
                    isDangerous={true}
                />
            </div>
        </div>
    );
}
