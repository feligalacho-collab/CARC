/*
 * firebase.js — Trae las partes de Firebase que usa la app (cuentas y base de datos).
 * Solo se descarga si hay un proyecto configurado en firebase-config.js.
 */
export { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
export {
  getAuth, connectAuthEmulator, onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, sendPasswordResetEmail, signOut, deleteUser,
  EmailAuthProvider, reauthenticateWithCredential,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
export {
  getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  addDoc, writeBatch, collection, query, where, orderBy, limit, limitToLast, onSnapshot,
  serverTimestamp, getCountFromServer,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
