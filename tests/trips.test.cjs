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
