// The Android build tools (aapt2, javac, d8, apksigner) and adb run inside this container image, so
// nobody installs the Android SDK. Pinned by digest: the image can't change under us.
// Source: https://github.com/cirruslabs/docker-images-android (tag 35: SDK platform 35, build-tools
// 35.0.0, platform-tools, JDK 21; tag 34's d8 crashes on inner classes from JDK 21's javac; the app
// still targets SDK 34). Multi-arch, but Google's aapt2 is x86-64 only: always run with
// --platform linux/amd64 (Rosetta on Apple Silicon, same as Samsung).
export const IMAGE = 'ghcr.io/cirruslabs/android-sdk@sha256:c724009e305b4607157287624033ab97f319af44c244bfc9f73b6293f3bb01b9';
export const SCRIPT = new URL('./container.sh', import.meta.url).pathname;
export const APP_ID = 'com.family.livetv';
