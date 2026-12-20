import { createStore } from 'vuex'
import { saveUserInfo, savePaymentHistory, getPaymentHistory, getOfferHistory as getLocalOfferHistory, saveOfferHistory } from '@/utils/localStorage'
import {
  getPaymentHistory as fetchServerPaymentHistory,
  getOfferHistory as fetchServerOfferHistory,
  getAuthSession,
  logoutPortal,
  setSessionExpiredHandler
} from '@/utils/api'

const initialSession = getAuthSession()

// Create a new store instance
const store = createStore({
  modules: {
    user: {
      namespaced: true,
      state: () => ({
        name: '',
        mobile: '', // Always store with country code like "+91-9876543210"
        hasUserInfo: false,
        // WhatsApp OTP session: unlocks the dashboard and the history
        isVerified: !!initialSession,
        verifiedMobile: initialSession ? initialSession.mobile : '',
        showLoginModal: false
      }),
      mutations: {
        setVerified(state, { mobile }) {
          state.isVerified = true
          state.verifiedMobile = mobile
        },
        clearVerified(state) {
          state.isVerified = false
          state.verifiedMobile = ''
        },
        setLoginModal(state, open) {
          state.showLoginModal = open
        },
        setUserInfo(state, { name, mobile }) {
          state.name = name
          state.mobile = mobile // Should be in format "+91-9876543210"
          state.hasUserInfo = !!(name && name.trim())
        }
      },
      actions: {
        openLogin({ commit }) {
          commit('setLoginModal', true)
        },
        async logout({ commit }) {
          await logoutPortal()
          commit('clearVerified')
          commit('payment/setPaymentHistory', [], { root: true })
          commit('payment/setOfferHistory', [], { root: true })
        }
      },
      getters: {
        userInfo: (state) => ({
          name: state.name,
          mobile: state.mobile,
          hasUserInfo: state.hasUserInfo
        }),
        // Parse mobile number to get country code and number separately
        parsedMobile: (state) => {
          if (!state.mobile) return { countryCode: '+91', number: '' }

          const match = state.mobile.match(/^\+(\d+)-(.+)$/)
          if (match) {
            return {
              countryCode: `+${match[1]}`,
              number: match[2]
            }
          }
          return { countryCode: '+91', number: state.mobile }
        }
      }
    },
    payment: {
      namespaced: true,
      state: () => ({
        // Donation form state
        amount: 0,
        name: '',
        mobile: '',
        district: '',
        zone: '',
        unit: '',
        currentStep: 1,
        transactionId: '',
        donationDate: null,

        // History collections
        paymentHistory: [],
        offerHistory: []
      }),
      mutations: {
        setAmount(state, amount) {
          state.amount = amount
        },
        setUserDetails(state, { name, mobile, district, zone, unit }) {
          state.name = name
          state.mobile = mobile
          state.district = district
          state.zone = zone
          state.unit = unit
        },
        nextStep(state) {
          state.currentStep++
        },
        prevStep(state) {
          state.currentStep--
        },
        resetForm(state) {
          state.amount = 0
          state.district = ''
          state.zone = ''
          state.unit = ''
          state.currentStep = 1
          state.transactionId = ''
          state.donationDate = null
        },
        setTransactionDetails(state, { transactionId, date }) {
          state.transactionId = transactionId
          state.donationDate = date
        },

        // Payment history mutations
        setPaymentHistory(state, history) {
          state.paymentHistory = history
        },
        addPaymentToHistory(state, payment) {
          state.paymentHistory.unshift(payment)
          // Save updated history to localStorage
          savePaymentHistory(state.paymentHistory)
        },

        // Offer history mutations
        setOfferHistory(state, history) {
          state.offerHistory = history
        },
        addOfferToHistory(state, offer) {
          state.offerHistory.unshift(offer)
          // Save updated offer history to localStorage
          saveOfferHistory(state.offerHistory)
        }
      },
      actions: {
        // Load payment history from localStorage and potentially from server
        async loadPaymentHistory({ commit, rootState }) {
          try {
            console.log('Loading payment history from store action...');

            const userInfo = rootState.user;
            console.log('User info in store action:', userInfo);

            if (!userInfo.mobile) {
              console.warn('No mobile number available, skipping server fetch');
              // Still load from localStorage if available
              const localHistory = getPaymentHistory()
              commit('setPaymentHistory', localHistory)
              return;
            }

            // Show some loading state if needed
            const serverHistory = await fetchServerPaymentHistory(userInfo.mobile);

            if (serverHistory && serverHistory.length > 0) {
              console.log('Server payment history loaded:', serverHistory);
              commit('setPaymentHistory', serverHistory);
              savePaymentHistory(serverHistory); // Update localStorage
            } else {
              console.log('No server data, loading from localStorage');
              // Fallback to localStorage
              const localHistory = getPaymentHistory()
              commit('setPaymentHistory', localHistory)
            }

          } catch (error) {
            console.error('Error in loadPaymentHistory action:', error);

            // Fallback to localStorage on error
            try {
              const localHistory = getPaymentHistory()
              commit('setPaymentHistory', localHistory)
              console.log('Loaded payment history from localStorage as fallback');
            } catch (localError) {
              console.error('Error loading from localStorage:', localError);
              // Set empty array as last resort
              commit('setPaymentHistory', [])
            }
          }
        },

        // Load offer history from localStorage and potentially from server
        async loadOfferHistory({ commit, rootState }) {
          try {
            console.log('Loading offer history from store action...');

            const userInfo = rootState.user;
            console.log('User info in store action:', userInfo);

            if (!userInfo.mobile) {
              console.warn('No mobile number available, skipping server fetch');
              // Still load from localStorage if available
              const localHistory = getLocalOfferHistory()
              commit('setOfferHistory', localHistory)
              return;
            }

            const serverHistory = await fetchServerOfferHistory(userInfo.mobile);

            if (serverHistory && serverHistory.length > 0) {
              console.log('Server offer history loaded:', serverHistory);
              commit('setOfferHistory', serverHistory);
              saveOfferHistory(serverHistory); // Update localStorage
            } else {
              console.log('No server data, loading from localStorage');
              // Fallback to localStorage
              const localHistory = getLocalOfferHistory()
              commit('setOfferHistory', localHistory)
            }

          } catch (error) {
            console.error('Error in loadOfferHistory action:', error);

            // Fallback to localStorage on error
            try {
              const localHistory = getLocalOfferHistory()
              commit('setOfferHistory', localHistory)
              console.log('Loaded offer history from localStorage as fallback');
            } catch (localError) {
              console.error('Error loading from localStorage:', localError);
              // Set empty array as last resort
              commit('setOfferHistory', [])
            }
          }
        },

        // Enhanced transaction saving
        saveTransaction({ commit, state, rootState }, transactionDetails) {
          console.log('Saving transaction:', transactionDetails);

          const payment = {
            transactionId: transactionDetails.transactionId,
            amount: state.amount,
            date: transactionDetails.date || new Date().toISOString(),
            userName: rootState.user.name || state.name,
            receiptUrl: transactionDetails.receiptUrl || null,
            status: 'completed'
          }

          console.log('Payment object to save:', payment);

          // Add to state and persist
          commit('addPaymentToHistory', payment)

          // Set current transaction details
          commit('setTransactionDetails', {
            transactionId: transactionDetails.transactionId,
            date: transactionDetails.date || new Date().toISOString()
          })
        },

        // Enhanced offer saving
        addOfferToHistory({ commit }, offerData) {
          console.log('Adding offer to history:', offerData);
          commit('addOfferToHistory', offerData)
        }
      },
      getters: {
        currentFormData: (state) => ({
          amount: state.amount,
          name: state.name,
          mobile: state.mobile,
          district: state.district,
          zone: state.zone,
          unit: state.unit,
          currentStep: state.currentStep
        }),
        paymentHistoryCount: (state) => state.paymentHistory.length,
        offerHistoryCount: (state) => state.offerHistory.length,
        totalDonated: (state) => {
          return state.paymentHistory.reduce((total, payment) => {
            return total + (parseFloat(payment.amount) || 0)
          }, 0)
        }
      }
    }
  }
})

// The server rejected the token (expired or revoked): lock the views again.
setSessionExpiredHandler(() => store.commit('user/clearVerified'))

export default store
