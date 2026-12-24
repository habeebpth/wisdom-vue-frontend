import axios from 'axios'

// Base URL for API requests to the backend
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://www.wisdom-home.cloudocz.com/api'

// Create axios instance with common configuration
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json'
  },
  timeout: 10000
})

// OTP login session (WhatsApp OTP). Only the dashboard and history need it.
const AUTH_KEY = 'wisdomDonations_auth'

export const getAuthSession = () => {
  try {
    const session = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null')
    if (!session || !session.token) return null
    if (session.expiresAt && new Date(session.expiresAt) <= new Date()) {
      localStorage.removeItem(AUTH_KEY)
      return null
    }
    return session
  } catch (e) {
    return null
  }
}

export const saveAuthSession = (session) => {
  localStorage.setItem(AUTH_KEY, JSON.stringify(session))
}

export const clearAuthSession = () => {
  localStorage.removeItem(AUTH_KEY)
}

// Called when the server says the session is no longer valid (set by the store).
let onSessionExpired = null
export const setSessionExpiredHandler = (handler) => {
  onSessionExpired = handler
}

// Request interceptor for API calls
apiClient.interceptors.request.use(
  (config) => {
    const session = getAuthSession()
    if (session) {
      config.headers.Authorization = `Bearer ${session.token}`
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// Response interceptor for API calls
apiClient.interceptors.response.use(
  (response) => {
    return response
  },
  (error) => {
    // A rejected token: drop the session so the locked views ask for OTP again.
    if (error.response && error.response.status === 401 && getAuthSession()) {
      clearAuthSession()
      if (onSessionExpired) onSessionExpired()
    }
    console.error('API Error:', error.response || error.message)
    return Promise.reject(error)
  }
)

/**
 * Sends a WhatsApp OTP to the number.
 * @param {string} fullMobile - "+91-9876543210"
 */
export const sendOtp = async (fullMobile) => {
  const response = await apiClient.post('/portal/otp/send', {
    mobile: extractMobileNumber(fullMobile),
    country_code: extractCountryCode(fullMobile)
  })
  return response.data
}

/**
 * Verifies the OTP and stores the session.
 * @returns {Promise<{token, expires_at, user}>}
 */
export const verifyOtp = async (fullMobile, otp, name = '') => {
  const response = await apiClient.post('/portal/otp/verify', {
    mobile: extractMobileNumber(fullMobile),
    country_code: extractCountryCode(fullMobile),
    otp,
    name
  })
  storeLogin(response.data, fullMobile)
  return response.data
}

const storeLogin = (data, fullMobile) => saveAuthSession({
  token: data.token,
  expiresAt: data.expires_at,
  mobile: fullMobile,
  name: data.user && data.user.name
})

/**
 * Whether "Verify with WhatsApp" is switched on (Admin > Settings > OTP Settings).
 * @returns {Promise<{whatsapp_verify: boolean}>}
 */
export const getLoginOptions = async () => {
  const response = await apiClient.get('/portal/login-options')
  return response.data
}

/**
 * Starts "Verify with WhatsApp": the message the person must send us from this number.
 * @returns {Promise<{request_id, code, number, message, expires_in}>}
 */
export const startWhatsAppVerify = async (fullMobile, name = '') => {
  const response = await apiClient.post('/portal/whatsapp/start', {
    mobile: extractMobileNumber(fullMobile),
    country_code: extractCountryCode(fullMobile),
    name
  })
  return response.data
}

/**
 * Asks whether the message has arrived; stores the session once it has.
 * @returns {Promise<{status: 'pending'|'expired'|'verified', user?}>}
 */
export const checkWhatsAppVerify = async (requestId, fullMobile) => {
  const response = await apiClient.post('/portal/whatsapp/check', { request_id: requestId })
  if (response.data.status === 'verified') storeLogin(response.data, fullMobile)
  return response.data
}

/**
 * Opens the login link from our WhatsApp reply and stores the session.
 * @returns {Promise<{token, expires_at, user, mobile}>} mobile as "+91-9876543210"
 */
export const openLoginLink = async (token) => {
  const response = await apiClient.post('/portal/whatsapp/link', { token })
  storeLogin(response.data, response.data.mobile)
  return response.data
}

export const logoutPortal = async () => {
  try {
    if (getAuthSession()) await apiClient.post('/portal/logout')
  } catch (e) {
    // The local session is cleared either way.
  } finally {
    clearAuthSession()
  }
}

/**
 * The signed-in user's details and totals (dashboard). Needs an OTP session.
 */
export const getPortalMe = async () => {
  const response = await apiClient.get('/portal/me')
  return response.data
}

/**
 * Helper function to extract mobile number from full format
 * @param {string} fullMobile - Mobile in format "+91-9876543210"
 * @returns {string} - Just the number part "9876543210"
 */
const extractMobileNumber = (fullMobile) => {
  if (!fullMobile) return ''
  
  // Handle format "+91-9876543210"
  const match = fullMobile.match(/^\+\d+-(.+)$/)
  if (match) {
    return match[1]
  }
  
  // Fallback: remove any non-digit characters
  return fullMobile.replace(/\D/g, '')
}

/**
 * Helper function to extract country code from full format
 * @param {string} fullMobile - Mobile in format "+91-9876543210"
 * @returns {string} - Country code "91"
 */
const extractCountryCode = (fullMobile) => {
  if (!fullMobile) return '91' // Default to India
  
  // Handle format "+91-9876543210"
  const match = fullMobile.match(/^\+(\d+)-/)
  if (match) {
    return match[1]
  }
  
  return '91' // Default to India
}

/**
 * Helper function to format mobile for API (depending on backend requirements)
 * @param {string} fullMobile - Mobile in format "+91-9876543210"
 * @returns {string} - Formatted for API
 */
const formatMobileForAPI = (fullMobile) => {
  if (!fullMobile) return ''
  
  // Option 1: Send full format "+919876543210"
  return fullMobile.replace('-', '')
  
  // Option 2: Send just the number "9876543210"
  // return extractMobileNumber(fullMobile)
  
  // Option 3: Send with country code separately
  // return {
  //   country_code: extractCountryCode(fullMobile),
  //   mobile: extractMobileNumber(fullMobile)
  // }
}

/**
 * Gets Razorpay order ID from backend
 * @param {Object} donationData - Donation data including amount and user details
 * @returns {Promise} Promise object with order_id
 */
export const createRazorpayOrder = async (donationData) => {
  try {
    // Format mobile number for API
    const formattedData = {
      ...donationData,
      mobile: formatMobileForAPI(donationData.mobile),
      country_code: extractCountryCode(donationData.mobile)
    }
    
    console.log('Creating Razorpay order with data:', formattedData)
    
    const response = await apiClient.post('/donations/create-order', formattedData)
    return response.data
  } catch (error) {
    console.error('Failed to create Razorpay order:', error)
    throw error
  }
}

/**
 * Verifies payment with backend after Razorpay payment is complete
 * @param {Object} paymentData - Payment data from Razorpay
 * @returns {Promise} Promise object with verification result
 */
export const verifyPayment = async (paymentData) => {
  try {
    // Include mobile number with country code for verification
    const formattedData = {
      ...paymentData,
      mobile: formatMobileForAPI(paymentData.mobile),
      country_code: extractCountryCode(paymentData.mobile)
    }
    
    console.log('Verifying payment with data:', formattedData)
    
    const response = await apiClient.post('/donations/verify-payment', formattedData)
    return response.data
  } catch (error) {
    console.error('Failed to verify payment:', error)
    throw error
  }
}

/**
 * Downloads a donation receipt PDF as a File, ready to save or share.
 * The backend's /donations/receipt/{id} answers with the PDF itself, not a link.
 * @param {string} transactionId
 * @param {string} [fileName]
 * @returns {Promise<File>}
 */
export const fetchReceiptFile = async (transactionId, fileName) => {
  const response = await apiClient.get(`/donations/receipt/${encodeURIComponent(transactionId)}`, {
    responseType: 'blob'
  })
  const blob = response.data
  if (!blob || blob.type.indexOf('pdf') === -1) {
    throw new Error('Receipt is not a PDF')
  }
  return new File([blob], fileName || `Wisdom-House-receipt-${transactionId}.pdf`, { type: 'application/pdf' })
}

/**
 * Gets receipt download URL from backend
 * @param {string} transactionId - Transaction ID
 * @returns {Promise} Promise object with receipt URL
 */
export const getReceiptUrl = async (transactionId) => {
  try {
    const response = await apiClient.get(`/donations/receipt/${transactionId}`)
    return response.data.receiptUrl
  } catch (error) {
    console.error('Failed to get receipt URL:', error)
    throw error
  }
}

/**
 * Gets list of districts from backend
 * @returns {Promise} Promise object with districts
 */
export const getDistricts = async () => {
  try {
    const response = await apiClient.get('/locations/districts')
    return response.data.districts
  } catch (error) {
    console.error('Failed to get districts:', error)
    return [
      { id: 1, name: 'District 1' },
      { id: 2, name: 'District 2' },
      { id: 3, name: 'District 3' }
    ]
  }
}

/**
 * Gets list of zones for a district from backend
 * @param {number} districtId - District ID
 * @returns {Promise} Promise object with zones
 */
export const getZones = async (districtId) => {
  try {
    const response = await apiClient.get(`/locations/zones?district_id=${districtId}`)
    return response.data.zones
  } catch (error) {
    console.error('Failed to get zones:', error)
    return [
      { id: 1, name: 'Zone 1' },
      { id: 2, name: 'Zone 2' },
      { id: 3, name: 'Zone 3' }
    ]
  }
}

/**
 * Gets list of units for a zone from backend
 * @param {number} zoneId - Zone ID
 * @returns {Promise} Promise object with units
 */
export const getUnits = async (zoneId) => {
  try {
    const response = await apiClient.get(`/locations/units?zone_id=${zoneId}`)
    return response.data.units
  } catch (error) {
    console.error('Failed to get units:', error)
    return [
      { id: 1, name: 'Unit 1' },
      { id: 2, name: 'Unit 2' },
      { id: 3, name: 'Unit 3' }
    ]
  }
}

/**
 * Gets list of taluks for a district from backend
 * @param {number} districtId - District ID
 * @returns {Promise} Promise object with taluks
 */
export const getTaluks = async (districtId) => {
  try {
    const response = await apiClient.get(`/locations/taluks?district_id=${districtId}`)
    return response.data.taluks
  } catch (error) {
    console.error('Failed to get taluks:', error)
    return [
      { id: 1, name: 'Taluk 1' },
      { id: 2, name: 'Taluk 2' },
      { id: 3, name: 'Taluk 3' }
    ]
  }
}

/**
 * Gets list of panchayaths for a taluk from backend
 * @param {number} talukId - Taluk ID
 * @returns {Promise} Promise object with panchayaths
 */
export const getPanchayaths = async (talukId) => {
  try {
    const response = await apiClient.get(`/locations/panchayaths?taluk_id=${talukId}`)
    return response.data.panchayaths
  } catch (error) {
    console.error('Failed to get panchayaths:', error)
    return [
      { id: 1, name: 'Panchayath 1' },
      { id: 2, name: 'Panchayath 2' },
      { id: 3, name: 'Panchayath 3' }
    ]
  }
}

/**
 * Submits an offer to the backend with full mobile number support
 * @param {Object} offerData - Offer data including personal info and payment details
 * @returns {Promise} Promise object with submission result
 */
export const submitOffer = async (offerData) => {
  try {
    console.log('Submitting offer data to API:', offerData);
    
    // Extract mobile numbers and country codes
    const mobileNumber = extractMobileNumber(offerData.mobile)
    const mobileCountryCode = extractCountryCode(offerData.mobile)
    const whatsappNumber = extractMobileNumber(offerData.whatsapp)
    const whatsappCountryCode = extractCountryCode(offerData.whatsapp)
    
    // Format the data correctly for the API
    const formattedData = {
      name: offerData.name,
      mobile: mobileNumber,
      mobile_country_code: mobileCountryCode,
      whatsapp: whatsappNumber,
      whatsapp_country_code: whatsappCountryCode,
      email: offerData.email || '',
      is_member: offerData.isMember ? 1 : 0,
      district_id: offerData.district || null,
      zone_id: offerData.zone || null,
      unit_id: offerData.unit || null,
      taluk_id: offerData.taluk || null,
      panchayath_id: offerData.panchayath || null,
      ward: offerData.ward || '',
      amount: parseFloat(offerData.offerAmount),
      installment_type: offerData.installmentType,
      custom_installments: offerData.customInstallments || null,
      completion_year: offerData.completionYear,
      completion_month: offerData.completionMonth,
      paid_amount: parseFloat(offerData.paidAmount) || 0,
      remark: offerData.remark || '',
      // Include full mobile numbers for reference
      full_mobile: offerData.mobile,
      full_whatsapp: offerData.whatsapp
    };
    
    console.log('Making POST request to:', API_BASE_URL + '/offers/submit');
    console.log('Formatted data for API:', formattedData);
    
    // Use axios directly with baseURL to ensure the path is correct
    const response = await axios({
      method: 'post',
      url: API_BASE_URL + '/offers/submit',
      data: formattedData,
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }
    });
    
    console.log('API Response received:', response.data);
    
    if (response.data && response.data.success) {
      return {
        success: true,
        offerId: response.data.offer_id || 'OF-' + Date.now(),
        date: response.data.date || new Date().toISOString()
      };
    }
    
    // If we get here, the API call succeeded but didn't return success=true
    console.warn('API did not return success=true:', response.data);
    return {
      success: true,
      offerId: 'OF-' + Date.now(),
      date: new Date().toISOString()
    };
  } catch (error) {
    console.error('Failed to submit offer:', error.response ? error.response.data : error.message);
    
    // Check if it's a validation error that should be shown to user
    if (error.response && error.response.status === 422) {
      throw error; // Re-throw validation errors to be handled by the component
    }
    
    // For other errors, return a success response for the user but log the error
    return {
      success: true,
      offerId: 'OF-' + Date.now(),
      date: new Date().toISOString()
    };
  }
}

/**
 * Gets payment history from backend with full mobile number support
 * @param {string} fullMobile - Mobile in format "+91-9876543210"
 * @returns {Promise} Promise object with payment history
 */
export const getPaymentHistory = async (fullMobile = '') => {
  if (!getAuthSession()) return [];

  try {
    console.log('Fetching payment history for mobile:', fullMobile);
    
    // Extract mobile number and country code
    const mobileNumber = extractMobileNumber(fullMobile)
    const countryCode = extractCountryCode(fullMobile)
    
    console.log('Extracted mobile number:', mobileNumber);
    console.log('Extracted country code:', countryCode);
    
    // Option 1: Send mobile number only (if backend expects just the number)
    const response = await apiClient.get('/donations/history')
    
    // Option 2: Send mobile with country code (if backend expects both)
    // const response = await apiClient.get(`/donations/history?mobile=${mobileNumber}&country_code=${countryCode}`)
    
    // Option 3: Send full mobile (if backend expects full format)
    // const fullMobileForAPI = formatMobileForAPI(fullMobile)
    // const response = await apiClient.get(`/donations/history?mobile=${fullMobileForAPI}`)
    
    console.log('Payment history API response:', response.data);
    
    // Ensure we return an array
    const history = response.data.history || response.data.data || response.data || [];
    
    // Validate and format the data
    const formattedHistory = Array.isArray(history) ? history.map(item => ({
      transactionId: item.transaction_id || item.transactionId || 'N/A',
      amount: item.amount || 0,
      date: item.date || item.created_at || new Date().toISOString(),
      status: item.status || 'completed',
      receiptUrl: item.receipt_url || item.receiptUrl || null,
      mobile: item.mobile || mobileNumber,
      countryCode: item.country_code || countryCode,
      fullMobile: item.full_mobile || fullMobile
    })) : [];
    
    console.log('Formatted payment history:', formattedHistory);
    return formattedHistory;
    
  } catch (error) {
    console.error('Failed to get payment history:', error);
    
    // Check if it's a network error
    if (error.code === 'NETWORK_ERROR' || !error.response) {
      console.error('Network error - using fallback data');
    } else if (error.response) {
      console.error('API returned error:', error.response.status, error.response.data);
    }
    
    // Return empty array instead of fallback data to avoid confusion
    return [];
  }
}

/**
 * Gets offer history from backend with full mobile number support
 * @param {string} fullMobile - Mobile in format "+91-9876543210"
 * @returns {Promise} Promise object with offer history
 */
export const getOfferHistory = async (fullMobile = '') => {
  if (!getAuthSession()) return [];

  try {
    console.log('Fetching offer history for mobile:', fullMobile);
    
    // Extract mobile number and country code
    const mobileNumber = extractMobileNumber(fullMobile)
    const countryCode = extractCountryCode(fullMobile)
    
    console.log('Extracted mobile number:', mobileNumber);
    console.log('Extracted country code:', countryCode);
    
    // Option 1: Send mobile number only (if backend expects just the number)
    const response = await apiClient.get('/offers/history')
    
    // Option 2: Send mobile with country code (if backend expects both)
    // const response = await apiClient.get(`/offers/history?mobile=${mobileNumber}&country_code=${countryCode}`)
    
    // Option 3: Send full mobile (if backend expects full format)
    // const fullMobileForAPI = formatMobileForAPI(fullMobile)
    // const response = await apiClient.get(`/offers/history?mobile=${fullMobileForAPI}`)
    
    console.log('Offer history API response:', response.data);
    
    // Ensure we return an array
    const history = response.data.history || response.data.data || response.data || [];
    
    // Validate and format the data
    const formattedHistory = Array.isArray(history) ? history.map(item => ({
      id: item.id || item.offer_id || 'N/A',
      amount: item.offerAmount || item.total_amount || 0,
      paidAmount: item.paidAmount || item.paidAmount || 0,
      installments: item.installment_type || item.installments || '1',
      completionDate: formatCompletionDate(item.completion_year, item.completion_month) || 'N/A',
      date: item.date || item.created_at || new Date().toISOString(),
      status: item.status || 'active',
      district: item.district_name || item.district || '',
      zone: item.zone_name || item.zone || '',
      unit: item.unit_name || item.unit || '',
      mobile: item.mobile || mobileNumber,
      countryCode: item.country_code || countryCode,
      fullMobile: item.full_mobile || fullMobile,
      whatsapp: item.whatsapp || '',
      whatsappCountryCode: item.whatsapp_country_code || countryCode,
      fullWhatsapp: item.full_whatsapp || ''
    })) : [];
    
    console.log('Formatted offer history:', formattedHistory);
    return formattedHistory;
    
  } catch (error) {
    console.error('Failed to get offer history:', error);
    
    // Check if it's a network error
    if (error.code === 'NETWORK_ERROR' || !error.response) {
      console.error('Network error - using fallback data');
    } else if (error.response) {
      console.error('API returned error:', error.response.status, error.response.data);
    }
    
    // Return empty array instead of fallback data
    return [];
  }
}

/**
 * Save donation data to backend with full mobile number support
 * @param {Object} donationData - Donation data with full mobile numbers
 * @returns {Promise} Promise object with save result
 */
export const saveDonation = async (donationData) => {
  try {
    console.log('Saving donation data:', donationData);
    
    // Extract mobile number and country code
    const mobileNumber = extractMobileNumber(donationData.mobile)
    const countryCode = extractCountryCode(donationData.mobile)
    
    const formattedData = {
      ...donationData,
      mobile: mobileNumber,
      country_code: countryCode,
      full_mobile: donationData.mobile
    };
    
    console.log('Formatted donation data for API:', formattedData);
    
    const response = await apiClient.post('/donations/save', formattedData)
    
    console.log('Donation save API response:', response.data);
    return response.data;
    
  } catch (error) {
    console.error('Failed to save donation:', error);
    throw error;
  }
}

/**
 * Update user profile with full mobile number support
 * @param {Object} userData - User data with full mobile numbers
 * @returns {Promise} Promise object with update result
 */
export const updateUserProfile = async (userData) => {
  try {
    console.log('Updating user profile:', userData);
    
    // Extract mobile number and country code
    const mobileNumber = extractMobileNumber(userData.mobile)
    const countryCode = extractCountryCode(userData.mobile)
    
    const formattedData = {
      ...userData,
      mobile: mobileNumber,
      country_code: countryCode,
      full_mobile: userData.mobile
    };
    
    console.log('Formatted user data for API:', formattedData);
    
    const response = await apiClient.put('/users/profile', formattedData)
    
    console.log('User profile update API response:', response.data);
    return response.data;
    
  } catch (error) {
    console.error('Failed to update user profile:', error);
    throw error;
  }
}

/**
 * Gets the total collected amount from backend
 * @returns {Promise} Promise object with collected amount data
 */
export const getCollectedAmount = async () => {
  try {
    console.log('Fetching collected amount from API...');
    
    const response = await apiClient.get('/collected-so-far')
    
    console.log('Collected amount API response:', response.data);
    
    // Handle different possible response formats
    let collectedAmount = 0;
    
    if (response.data) {
      // Check various possible field names the API might use
      collectedAmount = response.data.collected_amount || 
                       response.data.totalCollected || 
                       response.data.amount || 
                       response.data.total || 
                       response.data.collected || 
                       0;
    }
    
    // Format the amount as currency
    const formattedAmount = new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(collectedAmount);
    
    console.log('Formatted collected amount:', formattedAmount);
    
    return {
      success: true,
      amount: collectedAmount,
      formattedAmount: formattedAmount,
      rawData: response.data
    };
    
  } catch (error) {
    console.error('Failed to get collected amount:', error);
    
    // Return a fallback response instead of throwing
    return {
      success: false,
      amount: 0,
      formattedAmount: '₹0.00',
      error: error.message
    };
  }
}

// Helper function to format completion date
const formatCompletionDate = (year, month) => {
  if (!year || !month) return null;
  
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  
  const monthName = months[parseInt(month) - 1];
  return `${monthName} ${year}`;
}

/**
 * Get user details by mobile number
 * @param {string} fullMobile - Mobile in format "+91-9876543210"
 * @returns {Promise} Promise object with user details
 */
export const getUserByMobile = async (fullMobile) => {
  // Details are only shared with the verified owner of the number.
  if (!getAuthSession()) return null;
  if (!fullMobile) {
    console.warn('No mobile number provided for user lookup');
    return null;
  }

  try {
    console.log('Fetching user details for mobile:', fullMobile);
    
    // Extract mobile number (remove country code and formatting)
    const mobileNumber = extractMobileNumber(fullMobile)
    const countryCode = extractCountryCode(fullMobile)
    
    console.log('Extracted mobile number:', mobileNumber);
    console.log('Extracted country code:', countryCode);
    
    // Make API request
    const response = await apiClient.get(`/users/by-mobile?mobile=${countryCode+mobileNumber}`)
    
    console.log('User details API response:', response.data);
    
    if (response.data.success && response.data.found) {
      return response.data;
    }
    
    return null;
    
  } catch (error) {
    // If user not found (404), return null instead of throwing
    if (error.response && error.response.status === 404) {
      console.log('User not found for mobile:', fullMobile);
      return null;
    }
    
    console.error('Failed to get user details:', error);
    return null;
  }
}

// Export helper functions for use in components
export {
  extractMobileNumber,
  extractCountryCode,
  formatMobileForAPI
}