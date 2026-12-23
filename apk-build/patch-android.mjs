import fs from 'node:fs';
import path from 'node:path';

const androidRoot = path.resolve(process.cwd(), 'android');
const appSrcMain = path.join(androidRoot, 'app', 'src', 'main');
const pkgDir = path.join(appSrcMain, 'java', 'com', 'miskatwire', 'chat');
const manifestPath = path.join(appSrcMain, 'AndroidManifest.xml');
const mainActivityPath = path.join(pkgDir, 'MainActivity.java');
const rootGradlePath = path.join(androidRoot, 'build.gradle');
const appGradlePath = path.join(androidRoot, 'app', 'build.gradle');
const googleServicesPath = path.join(androidRoot, 'app', 'google-services.json');

if (!fs.existsSync(androidRoot)) {
  console.error('android/ folder not found. Run `npx cap add android` first.');
  process.exit(1);
}

// 1. Copy MiskatCallForegroundService.java
const serviceSrc = path.resolve(process.cwd(), 'apk-build', 'android-native', 'MiskatCallForegroundService.java');
if (fs.existsSync(serviceSrc)) {
  fs.mkdirSync(pkgDir, { recursive: true });
  fs.copyFileSync(serviceSrc, path.join(pkgDir, 'MiskatCallForegroundService.java'));
  console.log('Copied MiskatCallForegroundService.java');
}

// 2. Patch AndroidManifest.xml (permissions, PiP, lock-screen call wake, foreground service)
if (fs.existsSync(manifestPath)) {
  let xml = fs.readFileSync(manifestPath, 'utf8');
  const permissions = [
    'android.permission.INTERNET',
    'android.permission.ACCESS_NETWORK_STATE',
    'android.permission.CAMERA',
    'android.permission.RECORD_AUDIO',
    'android.permission.MODIFY_AUDIO_SETTINGS',
    'android.permission.VIBRATE',
    'android.permission.WAKE_LOCK',
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.USE_FULL_SCREEN_INTENT',
    'android.permission.RECEIVE_BOOT_COMPLETED',
    'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.FOREGROUND_SERVICE_MICROPHONE',
    'android.permission.FOREGROUND_SERVICE_CAMERA',
    'android.permission.FOREGROUND_SERVICE_PHONE_CALL',
  ];
  const permLines = permissions
    .filter((p) => !xml.includes(`"${p}"`))
    .map((p) => `    <uses-permission android:name="${p}" />`)
    .join('\n');
  if (permLines) {
    xml = xml.replace('<application', `${permLines}\n\n    <application`);
  }

  // Enable PiP & lock-screen display on MainActivity
  if (!xml.includes('android:supportsPictureInPicture=')) {
    xml = xml.replace(
      /android:name="\.MainActivity"/,
      'android:name=".MainActivity"\n            android:supportsPictureInPicture="true"\n            android:resizeableActivity="true"\n            android:showWhenLocked="true"\n            android:turnScreenOn="true"',
    );
  }

  // Register MiskatCallForegroundService
  if (!xml.includes('MiskatCallForegroundService')) {
    const serviceBlock = `        <service
            android:name=".MiskatCallForegroundService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="phoneCall|microphone|camera" />
`;
    xml = xml.replace('</application>', `${serviceBlock}\n    </application>`);
  }

  // Add default FCM notification channel metadata
  if (!xml.includes('com.google.firebase.messaging.default_notification_channel_id')) {
    const metaBlock = `        <meta-data
            android:name="com.google.firebase.messaging.default_notification_channel_id"
            android:value="mw_messages" />
`;
    xml = xml.replace('</application>', `${metaBlock}\n    </application>`);
  }

  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log('Patched AndroidManifest.xml');
}

// 3. Write enhanced MainActivity.java (notification channels, auto-PiP, lock-screen wake, MiskatNative bridge)
const mainActivitySource = `package com.miskatwire.chat;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PictureInPictureParams;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Rational;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private volatile boolean isCallActive = false;
    private volatile String activeCallType = "audio";
    private volatile String activeCallName = "MISKAT WIRE";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        createNotificationChannels();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            );
        }

        try {
            if (this.bridge != null && this.bridge.getWebView() != null) {
                WebView webView = this.bridge.getWebView();
                webView.addJavascriptInterface(new MiskatNativeBridge(), "MiskatNative");
            }
        } catch (Exception ignored) {
        }
    }

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager mgr = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (mgr == null) return;

        NotificationChannel msgChannel = new NotificationChannel(
                "mw_messages",
                "Messages",
                NotificationManager.IMPORTANCE_HIGH
        );
        msgChannel.setDescription("MISKAT WIRE message alerts");
        msgChannel.enableVibration(true);
        msgChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        mgr.createNotificationChannel(msgChannel);

        NotificationChannel callChannel = new NotificationChannel(
                "mw_calls",
                "Incoming Calls",
                NotificationManager.IMPORTANCE_HIGH
        );
        callChannel.setDescription("MISKAT WIRE incoming voice & video calls");
        callChannel.enableVibration(true);
        callChannel.setVibrationPattern(new long[]{0, 450, 150, 450, 150, 450});
        callChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        Uri ringtoneUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        if (ringtoneUri != null) {
            AudioAttributes audioAttrs = new AudioAttributes.Builder()
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                    .build();
            callChannel.setSound(ringtoneUri, audioAttrs);
        }
        mgr.createNotificationChannel(callChannel);
    }

    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (isCallActive && "video".equals(activeCallType) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            enterVideoPip();
        }
    }

    private void enterVideoPip() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                PictureInPictureParams params = new PictureInPictureParams.Builder()
                        .setAspectRatio(new Rational(9, 16))
                        .build();
                enterPictureInPictureMode(params);
            } catch (Exception ignored) {
            }
        }
    }

    private void syncCallForegroundService(boolean active, String callType, String displayName) {
        Intent svcIntent = new Intent(this, MiskatCallForegroundService.class);
        if (active) {
            svcIntent.putExtra(MiskatCallForegroundService.EXTRA_CALL_TYPE, callType);
            svcIntent.putExtra(MiskatCallForegroundService.EXTRA_DISPLAY_NAME, displayName);
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    startForegroundService(svcIntent);
                } else {
                    startService(svcIntent);
                }
            } catch (Exception ignored) {
            }
        } else {
            try {
                stopService(svcIntent);
            } catch (Exception ignored) {
            }
        }
    }

    private class MiskatNativeBridge {
        @JavascriptInterface
        public void setCallActive(boolean active, String callType, String displayName) {
            isCallActive = active;
            activeCallType = callType != null ? callType : "audio";
            activeCallName = displayName != null ? displayName : "MISKAT WIRE";
            runOnUiThread(() -> syncCallForegroundService(active, activeCallType, activeCallName));
        }

        @JavascriptInterface
        public void enterPipNow() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    enterVideoPip();
                }
            });
        }

        @JavascriptInterface
        public void openBatterySettings() {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                    intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception e) {
                    try {
                        Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                        fallback.setData(Uri.parse("package:" + getPackageName()));
                        fallback.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(fallback);
                    } catch (Exception ignored) {
                    }
                }
            });
        }

        @JavascriptInterface
        public void openNotificationSettings() {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                    intent.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                    intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception ignored) {
                }
            });
        }
    }
}
`;
fs.mkdirSync(pkgDir, { recursive: true });
fs.writeFileSync(mainActivityPath, mainActivitySource, 'utf8');
console.log('Updated MainActivity.java with channels, auto-PiP, lock-screen wake & MiskatNative bridge');

// 4. Conditionally apply Google Services plugin only if google-services.json exists
if (fs.existsSync(googleServicesPath)) {
  if (fs.existsSync(rootGradlePath)) {
    let rootGradle = fs.readFileSync(rootGradlePath, 'utf8');
    if (!rootGradle.includes('com.google.gms:google-services')) {
      rootGradle = rootGradle.replace(
        /dependencies\s*\{/,
        'dependencies {\n        classpath \'com.google.gms:google-services:4.4.2\'',
      );
      fs.writeFileSync(rootGradlePath, rootGradle, 'utf8');
    }
  }
  if (fs.existsSync(appGradlePath)) {
    let appGradle = fs.readFileSync(appGradlePath, 'utf8');
    if (!appGradle.includes("com.google.gms.google-services")) {
      appGradle += "\napply plugin: 'com.google.gms.google-services'\n";
      fs.writeFileSync(appGradlePath, appGradle, 'utf8');
    }
  }
  console.log('Enabled Google Services Gradle plugin (FCM active)');
} else {
  console.log('No google-services.json found; skipping Google Services plugin so build stays green');
}
