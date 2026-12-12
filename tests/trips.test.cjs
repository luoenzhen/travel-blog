const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

// Exercise the actual store and cache without contacting Firebase.
function load(file, mocks = {}) {
    const source = fs.readFileSync(file, 'utf8');
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    });
    const exports = {};
    new Function('exports', 'require', outputText)(exports, name => mocks[name] ?? require(name));
    return exports;
}

const cache = load('lib/tripCache.ts');
const auth = { user: null };
const cloud = {};
const { useTripStore: store } = load('store/tripStore.ts', {
    '@/lib/tripCache': cache,
    './authStore': { useAuthStore: { getState: () => auth } },
    '@/lib/firebase/trips': cloud,
    '@/lib/weather': {}
});
const storage = new Map();
global.window = {};
global.localStorage = {
    setItem: (key, value) => storage.set(key, value),
    getItem: key => storage.get(key) ?? null,
    removeItem: key => storage.delete(key)
};
const date = '2026-01-01T10:00:00';
const leg = { id: 'leg', type: 'flight', departureTime: date, arrivalTime: date, cost: 30 };
const fixture = {
    startDate: date, endDate: date, transportation: [leg],
    budget: { actualSpending: { flights: 30 } },
    days: [{ date, transportation: [leg, { ...leg, id: 'bus', type: 'bus' }] }]
};

test.beforeEach(() => {
    auth.user = null;
    storage.clear();
    store.getState().reset();
});

test('import, reload and delete a mirrored flight while preserving a day-only bus', async () => {
    const { importTrip, fetchTrips, removeTransportation } = store.getState();
    await importTrip(fixture);
    await fetchTrips();
    const [trip] = store.getState().trips;
    assert.equal(trip.days[0].transportation.length, 2);
    const flight = trip.days[0].transportation.find(t => t.type === 'flight');
    assert.equal(flight.id, trip.transportation[0].id);
    await removeTransportation(trip.id, flight.id);
    await fetchTrips();
    const [saved] = store.getState().trips;
    assert.equal(saved.transportation.length, 0);
    assert.deepEqual(saved.days[0].transportation.map(t => t.type), ['bus']);
    assert.equal(saved.budget.actualSpending.flights, 0);
});

test('concurrent sign-in sync creates one trip and deletion clears the user cache', async () => {
    const { importTrip, syncGuestTrips, setActiveTrip, removeTrip } = store.getState();
    await importTrip(fixture);
    auth.user = { id: 'owner' };
    const docs = [];
    cloud.getUserTrips = async () => docs.slice();
    cloud.createTrip = async data => {
        const doc = { ...data, id: 'cloud', userId: 'owner' };
        docs.push(doc);
        return doc;
    };
    cloud.deleteTrip = async id => assert.equal(id, 'cloud');
    await Promise.all([syncGuestTrips(), syncGuestTrips()]);
    assert.equal(docs.length, 1);
    assert.equal(store.getState().trips[0].days[0].tripId, 'cloud');
    setActiveTrip('cloud');
    await removeTrip('cloud');
    assert.equal(store.getState().activeTrip, null);
    assert.deepEqual(cache.loadTripsFromLocalStorage(cache.getUserCacheKey('owner')), []);
});

test('rejected cloud deletion keeps the booking and cached budget', async () => {
    await store.getState().importTrip(fixture);
    const [trip] = store.getState().trips;
    auth.user = { id: 'owner' };
    const key = cache.getUserCacheKey('owner');
    cache.saveTripsToLocalStorage([trip], key);
    const before = storage.get(key);
    cloud.updateTrip = async () => { throw new Error('rejected'); };
    await assert.rejects(store.getState().removeTransportation(trip.id, trip.transportation[0].id), /rejected/);
    assert.equal(store.getState().trips[0], trip);
    assert.equal(storage.get(key), before);
});

test('offline sync retains guest data and retries safely after reconnect', async () => {
    const { importTrip, syncGuestTrips } = store.getState();
    await importTrip(fixture);
    const key = cache.GUEST_TRIPS_STORAGE_KEY;
    const saved = storage.get(key);
    auth.user = { id: 'owner' };
    const docs = [];
    cloud.getUserTrips = async serverOnly => {
        assert.equal(serverOnly, true);
        throw new Error('offline');
    };
    cloud.createTrip = async data => {
        docs.push(data);
        return data;
    };
    await syncGuestTrips();
    assert.equal(storage.get(key), saved);
    assert.equal(docs.length, 0);
    cloud.getUserTrips = async () => docs.slice();
    await syncGuestTrips();
    assert.equal(storage.has(key), false);
    storage.set(key, saved);
    await syncGuestTrips();
    assert.equal(docs.length, 1);
});

const { tripGroup, bookings, todayPlan } = load('lib/tripView.ts');
const { Timestamp } = require('firebase/firestore');
const stamp = local => Timestamp.fromDate(new Date(local));

test('trip groups use local calendar days, including the full final day', () => {
    const trip = { startDate: stamp('2026-01-02T00:00'), endDate: stamp('2026-01-03T00:00') };
    assert.equal(tripGroup(trip, new Date('2026-01-01T23:59')), 'Upcoming');
    assert.equal(tripGroup(trip, new Date('2026-01-02T00:00')), 'Travelling');
    assert.equal(tripGroup(trip, new Date('2026-01-03T23:59')), 'Travelling');
    assert.equal(tripGroup(trip, new Date('2026-01-04T00:00')), 'Completed');
    assert.equal(tripGroup({ ...trip, archived: true }, new Date()), 'Archived');
});

test('Today ranks timed events and only shows check-in on arrival day', () => {
    const stay = { id: 's', name: 'Inn', checkInDate: '2026-01-01', checkOutDate: '2026-01-03',
        checkInTime: '3:00 PM', checkOutTime: '10:00 AM', cost: 180 };
    const day = { activities: [{ name: 'Walk', startTime: '' }], accommodation: stay };
    const trip = { stays: [stay], days: [day] };
    const plan = local => todayPlan(trip, day, new Date(local));
    assert.equal(plan('2026-01-01T14:30').next.name, 'Check in · Inn');
    assert.deepEqual(plan('2026-01-01T14:30').costs, { USD: 180 });
    assert.equal(plan('2026-01-02T14:30').next, undefined);
    assert.equal(plan('2026-01-02T14:30').tonight.name, 'Inn');
    assert.deepEqual(plan('2026-01-02T14:30').costs, {});
    assert.equal(plan('2026-01-03T09:00').next.name, 'Check out · Inn');
    assert.equal(plan('2026-01-03T09:00').tonight, undefined);
    day.activities.push({ name: 'Lunch', startTime: '12:00 PM', cost: 1500, currency: 'JPY' });
    assert.deepEqual(plan('2026-01-01T11:00').costs, { USD: 180, JPY: 1500 });
    assert.equal(plan('2026-01-01T11:00').next.name, 'Lunch');
    assert.equal(todayPlan({ days: [] }, {}, new Date()).next, undefined);
});

test('Bookings lists a mirrored flight once and edits and deletes a legacy day-only bus', async () => {
    const { importTrip, updateTransportation, removeTransportation, fetchTrips } = store.getState();
    await importTrip(fixture);
    const [trip] = store.getState().trips;
    const all = bookings(trip);
    assert.equal(all.transport.length, 2);
    const bus = all.transport.find(item => item.type === 'bus');
    await updateTransportation(trip.id, { ...bus, airline: 'Express' });
    assert.equal(bookings(store.getState().trips[0]).transport.length, 2);
    await removeTransportation(trip.id, bus.id);
    await fetchTrips();
    assert.deepEqual(bookings(store.getState().trips[0]).transport.map(t => t.type), ['flight']);
});

test('multi-night import reconciles daily stay copies through edit, delete and reload', async () => {
    const stay = { id: 'stay', name: 'Inn', checkInDate: '2026-01-01', checkOutDate: '2026-01-03',
        checkInTime: '15:00', checkOutTime: '10:00', cost: 180 };
    const { importTrip, updateAccommodation, removeAccommodation, fetchTrips } = store.getState();
    await importTrip({ startDate: date, endDate: '2026-01-03T00:00', stays: [stay],
        budget: { actualSpending: { accommodation: 180 } },
        days: [{ date, accommodation: stay }, { date: '2026-01-02T00:00', accommodation: stay },
            { date: '2026-01-03T00:00', accommodation: { name: 'Legacy hotel' } }] });
    await fetchTrips();
    const [trip] = store.getState().trips;
    const [hotel] = bookings(trip).stays.filter(s => s.name === 'Inn');
    assert.equal(bookings(trip).stays.length, 2);
    assert.deepEqual(todayPlan(trip, trip.days[0], new Date(date)).costs, { USD: 180 });
    await updateAccommodation(trip.id, { ...hotel, name: 'Updated' });
    await fetchTrips();
    assert.equal(store.getState().trips[0].days[1].accommodation.name, 'Updated');
    await removeAccommodation(trip.id, hotel.id);
    await fetchTrips();
    const [saved] = store.getState().trips;
    assert.deepEqual(bookings(saved).stays.map(s => s.name), ['Legacy hotel']);
    assert.equal(saved.budget.actualSpending.accommodation, 0);
});

test('Magic Wand filters conflicts, duplicates and unsuitable suggestions without calling Gemini', async () => {
    let prompt;
    const idea = (name, startTime, endTime) => ({ name, startTime, endTime,
        environment: 'indoor', cost: '25', location: { name: 'Kyoto' } });
    const suggestions = [
        idea('Too early', '08:00', '09:00'),
        idea('Lunch', '09:00', '10:00'),
        idea('Museum', '10:00 AM', '11:00 AM'),
        idea('Museum', '15:00', '16:00'),
        idea('Overlap', '10:30', '11:30'),
        idea('During train', '11:00', '11:30'),
        idea('During lunch', '12:30', '13:30'),
        { ...idea('Park', '14:00', '15:00'), environment: 'outdoor' }
    ];
    const previous = process.env.NEXT_PUBLIC_GEMINI_API_KEY;
    process.env.NEXT_PUBLIC_GEMINI_API_KEY = 'test-only';
    const ai = load('lib/ai.ts', {
        '@google/generative-ai': { GoogleGenerativeAI: class {
            getGenerativeModel() {
                return { generateContent: async ([input]) => {
                    prompt = input;
                    return { response: { text: () => JSON.stringify(suggestions) } };
                } };
            }
        } }
    });
    if (previous === undefined) delete process.env.NEXT_PUBLIC_GEMINI_API_KEY;
    else process.env.NEXT_PUBLIC_GEMINI_API_KEY = previous;
    const generate = mode => ai.generateMagicDayActivities('Kyoto', '2026-01-01',
        [idea('Lunch', '12:00 PM', '1:00 PM')], undefined, 'Kyoto', {
            mode, currency: 'JPY', now: '09:00', instructions: 'Quiet museums',
            transport: [{ departureTime: stamp('2026-01-01T11:00'), arrivalTime: stamp('2026-01-01T12:00') }]
        });
    const gaps = await generate('gaps');
    assert.deepEqual(gaps.map(a => a.name), ['Museum', 'Park']);
    assert.equal(gaps[0].currency, 'JPY');
    assert.equal(gaps[0].cost, 25);
    assert.match(prompt, /free intervals/);
    assert.deepEqual((await generate('rain')).map(a => a.name), ['Museum']);
    await generate('nearby');
    assert.match(prompt, /walking distance/);
    await generate('custom');
    assert.match(prompt, /Quiet museums/);
});
