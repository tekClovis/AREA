set -eu

flutter create --platforms=android --project-name area_spike --org dev.area .

sed -i 's/<application/<application android:usesCleartextTraffic="true"/' android/app/src/main/AndroidManifest.xml

sed -i 's#<application#<uses-permission android:name="android.permission.INTERNET"/>\n    <application#' android/app/src/main/AndroidManifest.xml

flutter pub get
flutter analyze
flutter build apk --release
cp build/app/outputs/flutter-apk/app-release.apk /out/area-spike.apk
chown "${HOST_UID:-1000}:${HOST_GID:-1000}" /out/area-spike.apk
echo "APK written to out/area-spike.apk"
