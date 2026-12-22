// mobile/plugins/withLauncherInset.js
const { withFinalizedMod } = require('expo/config-plugins');
const fs = require('node:fs/promises');
const path = require('node:path');

// Keep the bag's outer corners inside the circular mask of the 108 dp layer.
async function insetIcons(root) {
  const dir = path.join(root, 'app/src/main/res/mipmap-anydpi-v26');
  for (const name of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
    const file = path.join(dir, name);
    const xml = await fs.readFile(file, 'utf8');
    const foreground = '<foreground>\n        <inset android:drawable="@mipmap/ic_launcher_foreground" android:inset="25%"/>\n    </foreground>';
    if (xml.includes(foreground)) continue;
    const updated = xml.replace(/<foreground\s+android:drawable="@mipmap\/ic_launcher_foreground"\s*\/>/, foreground);
    if (updated === xml) throw new Error('Unexpected Expo launcher XML: ' + name);
    await fs.writeFile(file, updated);
  }
}

module.exports = config => withFinalizedMod(config, ['android', async mod => {
  await insetIcons(mod.modRequest.platformProjectRoot);
  return mod;
}]);

if (require.main === module) void insetIcons(path.join(__dirname, '../android'));
