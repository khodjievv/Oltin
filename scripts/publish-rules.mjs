// Publishes firestore.rules and storage.rules to the Firebase project, using the service-account key file.
//   node scripts/publish-rules.mjs "C:\Users\you\Downloads\oltin-877da-firebase-adminsdk-xxxx.json"
// The key file stays on your computer: it is only read here, never copied or uploaded anywhere else.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cert, initializeApp } from 'firebase-admin/app';
import { getSecurityRules } from 'firebase-admin/security-rules';

const keyPath = process.argv[2];
if (!keyPath || !fs.existsSync(keyPath)) {
  console.error('Give the path of the Firebase key file (.json), in quotes. Example:\n  node scripts/publish-rules.mjs "C:\\Users\\you\\Downloads\\oltin-877da-firebase-adminsdk-xxxx.json"');
  process.exit(1);
}
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const key = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
initializeApp({ credential: cert(key), storageBucket: 'oltin-877da.firebasestorage.app' });
const rules = getSecurityRules();

const fsRules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
const stRules = fs.readFileSync(path.join(root, 'storage.rules'), 'utf8');
try {
  await rules.releaseFirestoreRulesetFromSource(fsRules);
  console.log('✓ Database (Firestore) rules published');
  await rules.releaseStorageRulesetFromSource(stRules, 'oltin-877da.firebasestorage.app');
  console.log('✓ Photo (Storage) rules published');
} catch (e) {
  console.error('✗ Could not publish:', e.message);
  process.exit(1);
}
