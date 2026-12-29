import { getApps, initializeApp, cert, App } from 'firebase-admin/app';
import { getAuth, Auth } from 'firebase-admin/auth';
import { getMessaging, Messaging } from 'firebase-admin/messaging';
import { getStorage, Storage } from 'firebase-admin/storage';

const hasCert = Boolean(
  process.env.FIREBASE_PROJECT_ID &&
  process.env.FIREBASE_CLIENT_EMAIL &&
  process.env.FIREBASE_PRIVATE_KEY
);

const app: App = getApps().length
  ? getApps()[0]
  : initializeApp(
      hasCert
        ? {
            credential: cert({
              projectId: process.env.FIREBASE_PROJECT_ID,
              clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
              privateKey: process.env.FIREBASE_PRIVATE_KEY!.replace(/\\n/g, '\n'),
            }),
            storageBucket: process.env.FIREBASE_STORAGE_BUCKET,
          }
        : {
            projectId: process.env.FIREBASE_PROJECT_ID || 'white-caves-test',
            storageBucket: process.env.FIREBASE_STORAGE_BUCKET,
          }
    );

export const firebaseAuth: Auth = getAuth(app);
export const firebaseMessaging: Messaging = getMessaging(app);
export const firebaseStorage: Storage = getStorage(app);
