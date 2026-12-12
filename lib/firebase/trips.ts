import {
    collection,
    addDoc,
    updateDoc,
    deleteDoc,
    doc,
    getDocs,
    getDocsFromServer,
    getDocsFromCache,
    getDoc,
    query,
    where,
    orderBy,
    serverTimestamp,
    Timestamp
} from 'firebase/firestore';
import { db, auth } from './config';
import { Trip } from '@/types';

const ensureInitialized = () => {
    if (!db || !auth) {
        throw new Error('Firebase credentials missing. Feature unavailable in guest mode.');
    }
    return { db, auth };
};

// Helper to get collection ref safely
const getTripsCollection = () => {
    const { db } = ensureInitialized();
    return collection(db, 'trips');
};

// Create a new trip
export const createTrip = async (tripData: Partial<Trip>): Promise<Trip> => {
    const { auth } = ensureInitialized();
    const user = auth.currentUser;

    if (!user) {
        throw new Error('User must be logged in to create a trip');
    }

    // Destructure to remove 'id' if it exists in tripData, ensuring we don't try to write it to Firestore
    // as a field, which likely causes "Missing or insufficient permissions" error.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { id, userId, ...restOfTripData } = tripData;

    const newTripData = {
        ...restOfTripData,
        userId: user.uid,
        collaborators: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
    };

    const docRef = await addDoc(getTripsCollection(), newTripData);

    // Return the created trip with ID and solved timestamps (approximated for immediate UI update)
    return {
        id: docRef.id,
        ...newTripData,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
    } as Trip;
};

// Get all trips for the current user
export const getUserTrips = async (serverOnly = false): Promise<Trip[]> => {
    const { auth } = ensureInitialized();
    const user = auth.currentUser;

    if (!user) {
        return [];
    }

    const q = query(
        getTripsCollection(),
        where('userId', '==', user.uid),
        orderBy('startDate', 'desc')
    );

    if (serverOnly) {
        const snapshot = await getDocsFromServer(q);
        return snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id })) as Trip[];
    }

    try {
        const querySnapshot = await getDocs(q);
        return querySnapshot.docs.map(doc => ({
            ...doc.data(),
            id: doc.id
        })) as Trip[];
    } catch (error) {
        console.warn('Network fetch failed, attempting cache fallback:', error);
        try {
            const cacheSnapshot = await getDocsFromCache(q);
            return cacheSnapshot.docs.map(doc => ({
                ...doc.data(),
                id: doc.id
            })) as Trip[];
        } catch (cacheError) {
            console.error('Cache fallback also failed:', cacheError);
            throw error;
        }
    }
};

// Get a single trip by ID
export const getTripById = async (tripId: string): Promise<Trip | null> => {
    const { db } = ensureInitialized();
    const docRef = doc(db, 'trips', tripId);
    const docSnap = await getDoc(docRef);

    if (docSnap.exists()) {
        return { ...docSnap.data(), id: docSnap.id } as Trip;
    } else {
        return null;
    }
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const removeUndefined = (obj: any): any => {
    if (obj === null || obj === undefined) return null;
    if (typeof obj !== 'object') return obj;
    if (obj instanceof Timestamp) return obj;
    if (Array.isArray(obj)) return obj.map(removeUndefined);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const newObj: Record<string, any> = {};
    for (const key in obj) {
        const value = removeUndefined(obj[key]);
        if (value !== undefined) {
            newObj[key] = value;
        }
    }
    return newObj;
};

// Update a trip
export const updateTrip = async (tripId: string, updates: Partial<Trip>): Promise<void> => {
    const { db } = ensureInitialized();
    const docRef = doc(db, 'trips', tripId);

    const sanitizedUpdates = removeUndefined(updates);
    await updateDoc(docRef, {
        ...sanitizedUpdates,
        updatedAt: serverTimestamp(),
    });
};

// Delete a trip
export const deleteTrip = async (tripId: string): Promise<void> => {
    const { db } = ensureInitialized();
    const docRef = doc(db, 'trips', tripId);
    await deleteDoc(docRef);
};
