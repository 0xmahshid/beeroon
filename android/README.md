# Beeroon Android

The Android 7+ app opens `https://beeroon.ir/` in a Trusted Web Activity. A compatible Android browser runs the same Beeroon app and shares its browser session. Existing HTTPS links on `beeroon.vercel.app` also open in the app. A Custom Tabs browser without Trusted Web Activity support shows the site in a Custom Tab.

## Build

Install JDK 17 or 21, Android SDK Platform 36.1, Platform Tools and Build Tools 36.1.0. Set `ANDROID_HOME` to the SDK directory before running the wrapper.

```sh
cd android
./gradlew :app:assembleDebug
```

For a signed release, set `BEEROON_ANDROID_SIGNING_STORE` to the production PKCS#12 keystore path and `BEEROON_ANDROID_SIGNING_PASSWORD_FILE` to the path of a private password file. The certificate uses the `beeroon-release` key alias. Keep both files outside source control.

```sh
./gradlew :app:assembleRelease :app:bundleRelease
apksigner verify --verbose --print-certs app/build/outputs/apk/release/app-release.apk
```

The signed APK can be installed directly or uploaded in Cafe Bazaar's developer panel. For each new release, increment `versionCode` and sign with the original key. Back up the keystore and its password separately.

## Site association

Both `beeroon.ir` and `beeroon.vercel.app` must serve `/.well-known/assetlinks.json` with a public HTTPS 200 response and `application/json`. Compare the certificate fingerprint with the signed package before publishing. When a marketplace signs a package with a different certificate, add that public fingerprint to both domains' statements.

On an Android 12+ test device, run `adb install -r app/build/outputs/apk/release/app-release.apk` and `adb shell pm get-app-links app.beeroon.directory`. Check that both domains show as verified. Launch the app from its icon and open a link from each domain.
