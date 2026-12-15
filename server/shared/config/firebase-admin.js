const admin = require('firebase-admin');
const path = require('path');
const fs = require('fs');

let serviceAccount = null;
if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
    serviceAccount = {
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
    };
} else {
    const localKeyPath = path.join(__dirname, '../../serviceAccountKey.json');
    if (fs.existsSync(localKeyPath)) {
        try {
            serviceAccount = JSON.parse(fs.readFileSync(localKeyPath, 'utf8'));
        } catch (err) {
            console.warn('[Firebase Admin] Failed to parse local serviceAccountKey.json:', err.message);
        }
    }
}

if (!admin.apps.length && serviceAccount) {
    admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
    });
} else if (!admin.apps.length) {
    console.warn('[Firebase Admin] Credentials not configured; FCM push dispatch disabled.');
}

module.exports = admin;
