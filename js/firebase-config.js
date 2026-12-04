/*
 * firebase-config.js — Datos del proyecto de Firebase (usuarios y chat).
 *
 * Se sacan de la consola de Firebase: ⚙️ Configuración del proyecto → General →
 * Tus apps → App web → "Configuración del SDK". Estos datos NO son secretos:
 * Firebase está hecho para que vayan en la página. Lo que protege los chats son
 * las reglas de firestore.rules.
 *
 * Mientras esté en null, la app funciona igual pero sin usuarios ni chat.
 */
window.FIREBASE_CONFIG = {
  apiKey: 'AIzaSyD4TBpuzmUOtbuebhpUSw55I3x3aqwzxLc',
  authDomain: 'central-al-dia.firebaseapp.com',
  projectId: 'central-al-dia',
  storageBucket: 'central-al-dia.firebasestorage.app',
  messagingSenderId: '356655912620',
  appId: '1:356655912620:web:b71b4908cee9e31d69b109',
};
