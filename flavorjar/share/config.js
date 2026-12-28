// The only site-side settings. Keep in step with app/lib/share/share_config.dart.
window.FJ_CONFIG = {
  // Custom scheme of the installed app (works before the domain exists).
  appScheme: 'flavorjar://share/',
  // Store pages for "Get the app". Empty = the button is hidden. Google Play is in production (the public page offers the
  // install, checked signed out on 25.12.2026); the same address as kPlayStoreUrl in share_config.dart.
  playStoreUrl: 'https://play.google.com/store/apps/details?id=com.flavorjar.flavorjar',
  appStoreUrl: 'https://apps.apple.com/app/id6842415795',
  // The taste page's main button (taste/taste.js). The page appends &referrer=fj_taste%3D<code>, which the app reads on the phone
  // after the first start. Until the app is in production this link does not open for people outside the test track.
  // iPhone visitors get the App Store as the main button of the taste page (iOS has no install referrer).
  tasteStoreUrl: 'https://play.google.com/store/apps/details?id=com.flavorjar.flavorjar',
};
