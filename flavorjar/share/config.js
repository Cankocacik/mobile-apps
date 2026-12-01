// The only site-side settings. Keep in step with app/lib/share/share_config.dart.
window.FJ_CONFIG = {
  // Custom scheme of the installed app (works before the domain exists).
  appScheme: 'flavorjar://share/',
  // Store pages for "Get the app". Empty = the button is hidden until the app is listed.
  playStoreUrl: '',
  appStoreUrl: '',
  // The taste page's main button (taste/taste.js). The page appends &referrer=fj_taste%3D<code>, which the app reads on the phone
  // after the first start. Until the app is in production this link does not open for people outside the test track.
  tasteStoreUrl: 'https://play.google.com/store/apps/details?id=com.flavorjar.flavorjar',
};
