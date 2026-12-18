import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const projectId =
  process.env['FIREBASE_PROJECT_ID']?.trim() ||
  process.env['VITE_FIREBASE_PROJECT_ID']?.trim() ||
  firebaseConfig.projectId;

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId,
    });

export const adminAuth = getAuth(adminApp);
export const resolvedFirebaseProjectId = projectId;
