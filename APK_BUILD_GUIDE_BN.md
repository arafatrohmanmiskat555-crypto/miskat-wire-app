# MISKAT WIRE — নতুন GitHub Repository থেকে APK বানানোর সহজ গাইড

1. **প্রথমে Publish করুন:** AI Studio-তে **Publish** বাটনে চাপ দিন, যাতে নতুন সব আপডেট (Admin লগইন `398359`, WhatsApp-স্টাইল Three-Dot Menu, Contact Save ও Profile Photo Privacy, Back Button, Smooth Chat এবং Miskat AI) লাইভ হয়ে যায়।
2. **নতুন GitHub Repository কানেক্ট ও Push করুন:**
   - AI Studio-র **GitHub** বাটনে চাপ দিয়ে নতুন একটি GitHub Repository (যেমন: `miskat-wire-app`) তৈরি/সিলেক্ট করে **Push** করুন।
   - *যদি কোনো কারণে GitHub Push `.github/workflows/build-apk.yml` এর কারণে fail করে:* GitHub-এ গিয়ে নতুন রিপোজিটরিতে **Add file → Create new file** চাপুন, নাম দিন `.github/workflows/build-apk.yml`, তারপর `apk-build/build-android-apk.yml` ফাইলের লেখা কপি করে পেস্ট ও Commit করুন।
3. **APK Build করুন:**
   - আপনার GitHub Repository-তে **Actions** ট্যাবে যান।
   - বাম পাশে **Build MISKAT WIRE APK** সিলেক্ট করুন।
   - ডান পাশে **Run workflow** → সবুজ **Run workflow** বাটনে চাপ দিন (প্রায় ৪–৬ মিনিট লাগবে)।
4. **APK ডাউনলোড ও ইনস্টল করুন:**
   - বিল্ড সবুজ টিক (`✓`) হলে সেটির ভেতরে ঢুকে নিচে **Artifacts** সেকশন থেকে **`MISKAT-WIRE-APK`** ডাউনলোড করুন।
   - Zip ফাইলটি Extract করলে **`MISKAT-WIRE.apk`** পাবেন — ফোনে ইনস্টল করলেই নতুন লঞ্চার আইকনসহ সম্পূর্ণ আপডেট করা অ্যাপ চালু হয়ে যাবে!
