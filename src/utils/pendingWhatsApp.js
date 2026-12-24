/**
 * The "Verify with WhatsApp" request in progress. Phones may drop the page from memory while
 * WhatsApp is open; this lets the login carry on when the person comes back. This tab only.
 */
const KEY = 'wisdomDonations_pendingWhatsApp'

export const getPendingWhatsApp = () => {
  try {
    const request = JSON.parse(sessionStorage.getItem(KEY) || 'null')
    // A message that arrived at the last moment can still be collected for a few minutes.
    return request && request.expiresAt + 5 * 60 * 1000 > Date.now() ? request : null
  } catch (e) {
    return null
  }
}

export const savePendingWhatsApp = (request) => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(request))
  } catch (e) {
    // Private mode: works as long as the page stays open.
  }
}

export const clearPendingWhatsApp = () => {
  try {
    sessionStorage.removeItem(KEY)
  } catch (e) {
    // Nothing was stored.
  }
}
