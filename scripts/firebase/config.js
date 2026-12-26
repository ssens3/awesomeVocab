// ---------------------------------------------------------------------------------------------
//  PASTE YOUR FIREBASE CONFIGURATION HERE  (SETUP.md, step 3)
//
//  These values are public by design. They only say which Firebase project to talk to; your data
//  is protected by Google sign-in and by firestore.rules. Never put a service-account file, a
//  private key, or a password in this project.
// ---------------------------------------------------------------------------------------------
export const firebaseConfig = {
  apiKey: "AIzaSyAg5Hzyqzq1s05Gd2oydrW4H3bz8cTLF2k",
  authDomain: "awesomevocab.firebaseapp.com",
  projectId: "awesomevocab",
  appId: "1:596543717245:web:bc96b9ad73faee88f01614"

};

// For developers only: point the app at the Firebase emulators on your own computer.
// Leave this as null for normal use.
export const emulators = null; // { auth: 'http://127.0.0.1:9099', firestore: ['127.0.0.1', 8080] }

export const isConfigured = () => ['apiKey', 'authDomain', 'projectId', 'appId'].every((k) => firebaseConfig[k]);
