// Tests the Java part of the preview (MainActivity) on simulated Android versions, without a phone and without the Android SDK.
// Usage: node robo.mjs <folder that get.mjs filled> <work folder of PhonePreview/tools/build.mjs> compile
//        node robo.mjs <the same two folders> 26 | 30 | 34 | 36
// Build the APK first. The first folder must have no blank in its path.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const slashes = file => path.resolve(file).replaceAll('\\', '/'), here = slashes(import.meta.dirname);
const [robo, work] = process.argv.slice(2, 4).map(slashes), what = process.argv[4];
const java = `${process.env.JAVA_HOME || newestJdk()}/bin/`;
const jars = fs.readdirSync(`${robo}/jars`).filter(name => name.endsWith('.jar')).map(name => `${robo}/jars/${name}`);

if (what === 'compile') compile();
else test();

function compile() {
  write('res/com/android/tools/test_config.properties', [
    `android_merged_manifest=${here}/../../PhonePreview/android/AndroidManifest.xml`, `android_resource_apk=${work}/build/unsigned.apk`,
    `android_merged_assets=${work}/build/assets`, 'android_custom_package=com.panwadi.preview'
  ].join('\n'));
  write('res/com/panwadi/preview/robolectric.properties', 'sdk=26,30,34,36');
  // Robolectric asks for this class, which Android versions before 14 do not have.
  write('stubs/android/companion/virtual/VirtualDeviceManager.java', `package android.companion.virtual;
public class VirtualDeviceManager {
  public interface VirtualDeviceListener { default void onVirtualDeviceCreated(int id) {} default void onVirtualDeviceClosed(int id) {} }
}`);
  run('javac.exe', ['-nowarn', '-d', `${robo}/extra`, `${robo}/stubs/android/companion/virtual/VirtualDeviceManager.java`]);
  fs.rmSync(`${robo}/extra/android/companion/virtual/VirtualDeviceManager.class`, { force: true });
  const android = fs.readdirSync(`${robo}/android`).find(name => name.includes('-14-'));
  const { status, stdout, stderr } = run('javac.exe', ['-nowarn', '-d', `${robo}/classes`, '-cp', [...jars, `${robo}/android/${android}`, `${work}/build/classes`].join(';'), `${here}/MainActivityTest.java`]);
  console.log(stdout + stderr, status ? 'The test does not compile.' : 'The test is ready.');
  process.exit(status);
}

function test() {
  const start = Date.now(), opens = ['java.base/java.lang', 'java.base/java.lang.reflect', 'java.base/java.util', 'java.base/java.io', 'java.base/java.net', 'java.base/java.nio', 'java.base/java.text',
    'java.base/jdk.internal.access', 'java.base/jdk.internal.misc', 'java.base/sun.nio.ch', 'java.desktop/java.awt.font'];
  const { status, stdout, stderr } = run('java.exe', ['-Xmx700m', '-Drobolectric.offline=true', `-Drobolectric.dependency.dir=${robo}/android`, `-Drobolectric.enabledSdks=${what}`,
    '-Drobolectric.alwaysIncludeVariantMarkersInTestName=true', `-Dwww=${work}/www`, ...opens.map(name => `--add-opens=${name}=ALL-UNNAMED`),
    '-cp', [`${robo}/res`, `${robo}/classes`, `${robo}/extra`, `${work}/build/classes`, ...jars, `${work}/dl/android-all-14.jar`].join(';'), 'org.junit.runner.JUnitCore', 'com.panwadi.preview.MainActivityTest']);
  console.log(`--- Android API ${what}, ${((Date.now() - start) / 1000).toFixed(0)} s, exit ${status}`);
  console.log((stdout + stderr).split(/\r?\n/).filter(line => !/^\s+at (?!com\.panwadi)|^WARNING|^\s*$/.test(line)).join('\n').slice(-6000));
  process.exit(status);
}

function run(program, args) {
  const file = `${robo}/args.txt`;
  fs.writeFileSync(file, args.map(arg => `"${arg}"`).join('\n'));
  return spawnSync(java + program, [`@${file}`], { encoding: 'utf8', cwd: robo, maxBuffer: 1e8 });
}

function write(name, text) {
  fs.mkdirSync(path.dirname(`${robo}/${name}`), { recursive: true });
  fs.writeFileSync(`${robo}/${name}`, `${text}\n`);
}

function newestJdk() {
  const folder = 'C:/Program Files/Java', number = name => Number(name.match(/\d+/));
  return `${folder}/${fs.readdirSync(folder).filter(name => name.startsWith('jdk')).sort((a, b) => number(b) - number(a))[0]}`;
}
