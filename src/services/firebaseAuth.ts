import { initializeApp, type FirebaseApp } from "firebase/app";
import {
  browserLocalPersistence,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  inMemoryPersistence,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";

// `npm run practice` talks only to the local emulators (made-up company); everything else is live.
export const practice = import.meta.env.MODE === "practice";

const firebaseConfig = practice ? { apiKey: "practice", authDomain: "practice", projectId: "demo-operionos", appId: "practice" } : {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
};

export const hasFirebaseConfig = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId,
);

let firebaseApp: FirebaseApp | null = null;

if (hasFirebaseConfig) {
  firebaseApp = initializeApp(firebaseConfig);
}

export { firebaseApp };

let secondaryAuthApp: FirebaseApp | null = null;

export const auth = firebaseApp ? getAuth(firebaseApp) : null;

export const db = firebaseApp ? getFirestore(firebaseApp) : null;

if (practice && auth && db) {
  connectAuthEmulator(auth, "http://127.0.0.1:9095", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8085);
}

if (auth) {
  void setPersistence(auth, browserLocalPersistence);
}

export function watchAuth(callback: (user: User | null) => void) {
  if (!auth) return () => undefined;
  return onAuthStateChanged(auth, callback);
}

export async function signUpWithEmail(name: string, email: string, password: string) {
  if (!auth) throw new Error("Firebase is not configured.");
  const result = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(result.user, { displayName: name });
  try {
    await sendEmailVerification(result.user);
  } catch (error) {
    console.warn("Firebase verification email could not be sent. Continuing with OTP verification.", error);
  }
  return result.user;
}

// Creates the login through a second Firebase app so the owner stays signed in.
// If saving the profile fails, the new login is removed again, so the owner can retry.
export async function createInvitedUser(name: string, email: string, password: string, saveProfile: (uid: string) => Promise<void>) {
  if (!firebaseApp) throw new Error("Firebase is not configured.");
  if (!secondaryAuthApp) {
    secondaryAuthApp = initializeApp(firebaseConfig, "operion-invite-auth");
    if (practice) connectAuthEmulator(getAuth(secondaryAuthApp), "http://127.0.0.1:9095", { disableWarnings: true });
  }
  const invitedAuth = getAuth(secondaryAuthApp);
  await setPersistence(invitedAuth, inMemoryPersistence);
  const { user } = await createUserWithEmailAndPassword(invitedAuth, email, password);
  try {
    await updateProfile(user, { displayName: name });
    await saveProfile(user.uid);
  } catch (error) {
    await deleteUser(user);
    throw error;
  } finally {
    await signOut(invitedAuth);
  }
}

export async function signInWithEmail(email: string, password: string) {
  if (!auth) throw new Error("Firebase is not configured.");
  const result = await signInWithEmailAndPassword(auth, email, password);
  return result.user;
}

export async function signInWithGoogle() {
  if (!auth) throw new Error("Firebase is not configured.");
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function resendVerificationEmail() {
  if (!auth?.currentUser) throw new Error("No signed-in user found.");
  await sendEmailVerification(auth.currentUser);
}

export async function refreshCurrentUser() {
  if (!auth?.currentUser) return null;
  await auth.currentUser.reload();
  return auth.currentUser;
}

export async function resetPassword(email: string) {
  if (!auth) throw new Error("Firebase is not configured.");
  await sendPasswordResetEmail(auth, email);
}

export async function changePassword(current: string, next: string) {
  const user = auth?.currentUser;
  if (!user?.email) throw new Error("No signed-in user found.");
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, current));
  await updatePassword(user, next);
}

export async function signOutFirebase() {
  if (!auth) return;
  await signOut(auth);
  // Start clean: the next person on this computer must not get anything still in this tab's memory.
  window.location.hash = "";
  window.location.reload();
}
