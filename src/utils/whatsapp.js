/**
 * Links that open WhatsApp with a ready-made message.
 *
 * A web page cannot see which apps are installed, so the choice between WhatsApp and WhatsApp
 * Business is left to the phone:
 *  - Android: an intent link that names no app. With both installed Android shows its own chooser
 *    at the bottom of the screen; with one it opens straight away; with none it falls back to wa.me.
 *  - iPhone has no such chooser: WhatsApp opens directly, and WhatsApp Business has its own link.
 *  - Computers: wa.me, which offers the desktop app or WhatsApp Web.
 */
export const devicePlatform = () => {
  const ua = navigator.userAgent || ''
  if (/android/i.test(ua)) return 'android'
  // An iPad reports itself as a Mac, but has a touch screen.
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'ios'
  return 'desktop'
}

/**
 * @param {string} number - Digits with country code
 * @param {string} message
 * @returns {{open: string, business: string|null, web: string}}
 */
export const whatsappLinks = (number, message, platform = devicePlatform()) => {
  const text = encodeURIComponent(message)
  const web = `https://wa.me/${number}?text=${text}`
  const query = `send?phone=${number}&text=${text}`

  if (platform === 'android') {
    return {
      open: `intent://${query}#Intent;scheme=whatsapp;S.browser_fallback_url=${encodeURIComponent(web)};end`,
      business: null,
      web
    }
  }
  if (platform === 'ios') {
    return { open: `whatsapp://${query}`, business: `whatsapp-smb://${query}`, web }
  }
  return { open: web, business: null, web }
}
