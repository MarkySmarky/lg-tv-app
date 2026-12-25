# Android (experimental)

The steps for every TV are in the root [AGENTS.md](../../AGENTS.md); this is what differs here.

Android TV, Google TV, Fire TV and Android car head units; not Android Automotive or Android Auto.

## Installing

- Prefer `install android --tv <ip> --apk latest`: it pushes the CI build (GitHub release `latest`) with this computer's
  `adb` only (doctor gives the install command; no Docker). **If the person changed the app, that build doesn't have their
  changes:** leave `--apk` out.
- Without `--apk`, the APK is built from source in a container (Docker/Colima) and gets this computer's own signing key.
  `--apk <file>` pushes a file you have.
- A device keeps the kind it was first given (CI build or local build: different keys); mixing them exits 2 and explains.
- Keep `~/.livetv/android/release.keystore` and `keystore.pwd`: with a new key the device refuses updates.

The person turns on debugging:
- TV/Google TV: Settings → Device Preferences → About → press OK on Build 7 times, then Developer options → Network debugging.
- Fire TV: Developer options → ADB debugging.
- Head unit: Settings → About → tap Build number 7 times, then Developer options → Wireless/ADB debugging.
- Only Wireless debugging (no port 5555)? They read out IP:port, pairing port and code:
  `install android --tv <ip> --port <p> --pair-port <pp> --passphrase <code>`.
- The TV's "Allow debugging?" prompt makes the install exit 2: the person chooses Allow (tick Always allow), then run again.

## One-time CI setup

1. `npm run tv -- install android --package-only` (builds `~/.livetv/android/LiveTV.apk`, creates the key if missing).
2. `base64 -i ~/.livetv/android/release.keystore | gh secret set ANDROID_KEYSTORE_B64`
3. `gh secret set ANDROID_KEYSTORE_PWD < ~/.livetv/android/keystore.pwd`

Never cat or echo the key or its password.
