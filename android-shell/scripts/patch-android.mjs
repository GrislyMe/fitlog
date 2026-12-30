import fs from 'node:fs';
import path from 'node:path';

const manifestPath = path.resolve('android/app/src/main/AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');

const permissions = [
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.USE_EXACT_ALARM',
];

for (const perm of permissions) {
  if (!manifest.includes(perm)) {
    manifest = manifest.replace(
      '<application',
      `<uses-permission android:name="${perm}" />\n\n    <application`
    );
  }
}

fs.writeFileSync(manifestPath, manifest, 'utf8');
console.log('Patched AndroidManifest.xml with notification & exact alarm permissions.');

// Replace default Capacitor launcher icons with FitLog icon
const iconSrc = path.resolve('../icons/icon-512.png');
const resDir = path.resolve('android/app/src/main/res');
if (fs.existsSync(iconSrc) && fs.existsSync(resDir)) {
  const dirs = fs.readdirSync(resDir).filter((d) => d.startsWith('mipmap-'));
  for (const d of dirs) {
    const targetDir = path.join(resDir, d);
    for (const file of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
      const targetFile = path.join(targetDir, file);
      if (fs.existsSync(targetFile)) {
        fs.copyFileSync(iconSrc, targetFile);
      }
    }
  }
  console.log('Replaced Android launcher icons with FitLog icon.');
}
