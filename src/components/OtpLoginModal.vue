<template>
  <div class="otp-overlay" @click.self="close">
    <div class="otp-card" role="dialog" aria-modal="true" aria-labelledby="otp-title">
      <button type="button" class="otp-close" @click="close" aria-label="Close">
        <i class="fas fa-times"></i>
      </button>

      <div class="otp-badge" aria-hidden="true">
        <i :class="step === 'whatsapp' ? 'fab fa-whatsapp' : 'fas fa-mobile-alt'"></i>
      </div>
      <h2 id="otp-title" class="otp-title">
        {{ titles[step] }}
      </h2>
      <p class="otp-sub" v-if="step === 'phone'">
        <template v-if="!isIndian">To see your contributions and history, please verify your number with WhatsApp.</template>
        <template v-else-if="whatsappOffered">To see your contributions and history, please verify your mobile number.</template>
        <template v-else>To see your contributions and history, we'll send a one-time code to your phone.</template>
      </p>
      <p class="otp-sub" v-else-if="step === 'whatsapp'">
        Send the ready-made message from <strong>+{{ country.code }} {{ mobile }}</strong>, then come back to this page.
        <button type="button" class="otp-link" @click="changeNumber">Change</button>
      </p>
      <p class="otp-sub" v-else>
        We sent a {{ codeLength }}-digit code to <strong>+{{ country.code }} {{ mobile }}</strong> {{ channel === 'sms' ? 'by SMS' : 'on WhatsApp' }}.
        <button type="button" class="otp-link" @click="changeNumber">Change</button>
      </p>

      <!-- Step 1: phone -->
      <form v-if="step === 'phone'" @submit.prevent="isIndian ? requestCode() : startWhatsApp()">
        <label for="otp-mobile" class="form-label">Mobile number</label>
        <div class="flex">
          <div class="relative otp-country">
            <button type="button" @click="showCountryDropdown = !showCountryDropdown"
              class="flex items-center h-full px-3 py-2 border border-r-0 border-gray-300 rounded-l-md bg-gray-50 text-sm">
              <span class="mr-2">{{ country.flag }}</span>
              <span class="mr-1">+{{ country.code }}</span>
              <i class="fas fa-chevron-down text-xs"></i>
            </button>
            <div v-if="showCountryDropdown"
              class="absolute top-full left-0 z-50 w-72 max-h-60 overflow-y-auto bg-white border border-gray-300 rounded-md shadow-lg">
              <div class="p-2">
                <input v-model="countrySearch" type="text" placeholder="Search countries..."
                  class="w-full px-3 py-2 border border-gray-300 rounded-md text-sm" />
              </div>
              <button v-for="c in filteredCountries" :key="c.name" type="button" @click="selectCountry(c)"
                class="w-full flex items-center px-3 py-2 text-left hover:bg-gray-100">
                <span class="mr-3">{{ c.flag }}</span>
                <span class="mr-2 text-sm font-mono">+{{ c.code }}</span>
                <span class="text-sm">{{ c.name }}</span>
              </button>
            </div>
          </div>
          <input id="otp-mobile" v-model="mobile" type="tel" inputmode="numeric" autocomplete="tel-national"
            class="flex-1 form-input rounded-l-none" placeholder="Mobile number" required />
        </div>
        <p v-if="error" class="otp-error">{{ error }}</p>
        <!-- Codes are for Indian numbers only; everyone else verifies with WhatsApp. -->
        <template v-if="isIndian">
          <button type="submit" class="otp-primary" :disabled="loading">
            <i v-if="loading" class="fas fa-spinner fa-spin mr-2"></i>
            Send code
          </button>
          <template v-if="whatsappOffered">
            <div class="otp-or"><span>or</span></div>
            <button type="button" class="otp-secondary" :disabled="loading || waLoading" @click="startWhatsApp">
              <i :class="waLoading ? 'fas fa-spinner fa-spin' : 'fab fa-whatsapp'" class="mr-2"></i>
              Verify with WhatsApp
            </button>
          </template>
        </template>
        <p v-else-if="whatsappOffered === false" class="otp-notice" role="status">
          Login for numbers outside India is not available right now. Please try again later.
        </p>
        <button v-else type="submit" class="otp-primary" :disabled="waLoading">
          <i :class="waLoading ? 'fas fa-spinner fa-spin' : 'fab fa-whatsapp'" class="mr-2"></i>
          Verify with WhatsApp
        </button>
      </form>

      <!-- Step 2, WhatsApp: the person sends us the message -->
      <div v-else-if="step === 'whatsapp'">
        <template v-if="!waExpired">
          <!-- Must reach us unchanged, so page translation leaves it alone. -->
          <p class="otp-message notranslate" translate="no">{{ wa.message }}</p>
          <a class="otp-primary otp-button-link" :href="waLinks.open" :target="waTarget" rel="noopener">
            <i class="fab fa-whatsapp mr-2"></i>Open WhatsApp
          </a>
          <a v-if="waLinks.business" class="otp-secondary otp-button-link" :href="waLinks.business">
            Use WhatsApp Business
          </a>
          <p class="otp-waiting" role="status">
            <i class="fas fa-spinner fa-spin mr-2" aria-hidden="true"></i>Waiting for your message…
          </p>
          <p class="otp-help">
            WhatsApp did not open?
            <a v-if="waLinks.web !== waLinks.open" class="otp-link" :href="waLinks.web" target="_blank" rel="noopener">Try this link</a>
            <span v-if="waLinks.web !== waLinks.open"> or send</span><span v-else>Send</span>
            the message above to <strong class="notranslate" translate="no">+{{ wa.number }}</strong>.
          </p>
        </template>
        <template v-else>
          <p class="otp-error">This request has expired. Please start again.</p>
          <button type="button" class="otp-primary" :disabled="waLoading" @click="startWhatsApp">
            <i v-if="waLoading" class="fas fa-spinner fa-spin mr-2"></i>
            Try again
          </button>
        </template>
        <p v-if="error" class="otp-error">{{ error }}</p>
      </div>

      <!-- Step 2: code -->
      <form v-else @submit.prevent="confirmCode">
        <label for="otp-code" class="form-label">Verification code</label>
        <input id="otp-code" ref="codeInput" v-model="code" type="text" inputmode="numeric"
          autocomplete="one-time-code" :maxlength="codeLength" class="form-input otp-code-input"
          placeholder="••••••" required />
        <p v-if="debugOtp" class="otp-debug">Test mode code: {{ debugOtp }}</p>
        <p v-if="error" class="otp-error">{{ error }}</p>
        <button type="submit" class="otp-primary" :disabled="loading || code.length < 4">
          <i v-if="loading" class="fas fa-spinner fa-spin mr-2"></i>
          Verify &amp; continue
        </button>
        <p class="otp-resend">
          <span v-if="resendIn > 0">Resend code in {{ resendIn }}s</span>
          <button v-else type="button" class="otp-link" @click="requestCode" :disabled="loading">Resend code</button>
        </p>
      </form>
    </div>
  </div>
</template>

<script>
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
import { useStore } from 'vuex'
import { sendOtp, verifyOtp, getLoginOptions, startWhatsAppVerify, checkWhatsAppVerify } from '@/utils/api'
import { devicePlatform, whatsappLinks } from '@/utils/whatsapp'
import { getPendingWhatsApp, savePendingWhatsApp, clearPendingWhatsApp } from '@/utils/pendingWhatsApp'
import {
  validateMobileNumber,
  searchCountries,
  parseStoredMobileForDisplay,
  formatMobileForDatabase
} from '@/utils/mobileValidation'
import { saveUserInfo } from '@/utils/localStorage'

export default {
  name: 'OtpLoginModal',
  emits: ['close', 'verified'],
  setup(props, { emit }) {
    const store = useStore()

    // Set when the phone dropped this page from memory while WhatsApp was open.
    const pending = getPendingWhatsApp()

    const step = ref('phone')
    const titles = { phone: 'Verify your number', code: 'Enter the code', whatsapp: 'Send us a message on WhatsApp' }
    const parsed = parseStoredMobileForDisplay(pending ? pending.fullMobile : store.state.user.mobile)
    const country = ref(parsed.country)
    const mobile = ref(parsed.mobileNumber)
    const code = ref('')
    const codeLength = 6
    const error = ref('')
    const loading = ref(false)
    const debugOtp = ref('')
    const channel = ref('whatsapp')
    const resendIn = ref(0)
    const codeInput = ref(null)
    let timer = null

    const showCountryDropdown = ref(false)
    const countrySearch = ref('')
    const filteredCountries = computed(() => searchCountries(countrySearch.value))
    const selectCountry = (c) => {
      country.value = c
      error.value = ''
      showCountryDropdown.value = false
      countrySearch.value = ''
    }

    const isIndian = computed(() => String(country.value.code) === '91')

    const fullMobile = () => formatMobileForDatabase(mobile.value, country.value)

    const startCountdown = (seconds) => {
      resendIn.value = seconds || 60
      clearInterval(timer)
      timer = setInterval(() => {
        resendIn.value = Math.max(0, resendIn.value - 1)
        if (resendIn.value === 0) clearInterval(timer)
      }, 1000)
    }

    const messageFrom = (e, fallback) =>
      (e.response && e.response.data && e.response.data.message) || fallback

    const requestCode = async () => {
      if (loading.value) return
      error.value = ''
      const invalid = validateMobileNumber(mobile.value, country.value, 'Mobile')
      if (invalid) {
        error.value = invalid
        return
      }

      loading.value = true
      try {
        const data = await sendOtp(fullMobile())
        debugOtp.value = data.debug_otp || ''
        channel.value = data.channel || 'whatsapp'
        step.value = 'code'
        code.value = ''
        startCountdown(data.retry_after)
        await nextTick()
        if (codeInput.value) codeInput.value.focus()
      } catch (e) {
        const retry = e.response && e.response.data && e.response.data.retry_after
        // Already sent a moment ago: let them type the code they have.
        if (e.response && e.response.status === 429 && step.value === 'phone' && retry && retry <= 60) {
          step.value = 'code'
          startCountdown(retry)
        } else {
          error.value = messageFrom(e, 'Could not send the code. Please try again.')
        }
      } finally {
        loading.value = false
      }
    }

    const finishLogin = (data, verifiedMobile) => {
      const name = store.state.user.name || (data.user && data.user.name) || ''
      const userData = { name, mobile: verifiedMobile }
      saveUserInfo(userData)
      store.commit('user/setUserInfo', userData)
      store.commit('user/setVerified', { mobile: verifiedMobile })
      emit('verified')
      close()
    }

    // --- Verify with WhatsApp ---
    // null until the server has answered (or if it could not be asked).
    const whatsappOffered = ref(null)
    const wa = ref(null)
    const waLoading = ref(false)
    const waExpired = ref(false)
    const waLinks = computed(() => (wa.value ? whatsappLinks(wa.value.number, wa.value.message) : {}))
    const waTarget = devicePlatform() === 'desktop' ? '_blank' : null
    const POLL_MS = 3000
    let pollTimer = null
    let checking = false

    const stopPolling = () => clearTimeout(pollTimer)

    const waitForMessage = (request) => {
      wa.value = request
      waExpired.value = false
      step.value = 'whatsapp'
      stopPolling()
      pollTimer = setTimeout(checkMessage, POLL_MS)
    }

    const checkMessage = async () => {
      stopPolling()
      // While WhatsApp is in front an answer could be lost; onVisible asks again on return.
      if (checking || document.hidden || !wa.value || waExpired.value) return

      const request = wa.value
      checking = true
      try {
        const data = await checkWhatsAppVerify(request.request_id, request.fullMobile)
        if (data.status === 'verified') {
          clearPendingWhatsApp()
          // Closed or changed meanwhile: the number is verified all the same.
          wa.value = null
          finishLogin(data, request.fullMobile)
          return
        }
        if (data.status === 'expired' && wa.value === request) {
          waExpired.value = true
          clearPendingWhatsApp()
        }
      } catch (e) {
        // No connection for a moment: the next round tries again.
      } finally {
        checking = false
      }
      if (wa.value && !waExpired.value) pollTimer = setTimeout(checkMessage, POLL_MS)
    }

    const onVisible = () => {
      if (!document.hidden) checkMessage()
    }

    const startWhatsApp = async () => {
      // The Enter key can submit while the button is not shown.
      if (waLoading.value || (!isIndian.value && whatsappOffered.value === false)) return
      error.value = ''
      const invalid = validateMobileNumber(mobile.value, country.value, 'Mobile')
      if (invalid) {
        error.value = invalid
        return
      }

      waLoading.value = true
      try {
        const number = fullMobile()
        const data = await startWhatsAppVerify(number, store.state.user.name || '')
        const request = { ...data, fullMobile: number, expiresAt: Date.now() + data.expires_in * 1000 }
        savePendingWhatsApp(request)
        waitForMessage(request)
        // On phones, straight to WhatsApp. Browsers block new tabs opened after a wait, so on a
        // computer the button on the next screen does it.
        if (devicePlatform() !== 'desktop') window.location.href = waLinks.value.open
      } catch (e) {
        error.value = messageFrom(e, 'Could not start WhatsApp verification. Please try again.')
      } finally {
        waLoading.value = false
      }
    }

    const cancelWhatsApp = () => {
      stopPolling()
      wa.value = null
      clearPendingWhatsApp()
    }

    const confirmCode = async () => {
      error.value = ''
      loading.value = true
      try {
        const data = await verifyOtp(fullMobile(), code.value.trim(), store.state.user.name || '')
        finishLogin(data, fullMobile())
      } catch (e) {
        error.value = messageFrom(e, 'Verification failed. Please try again.')
        if (e.response && e.response.data && ['expired', 'locked'].includes(e.response.data.status)) {
          resendIn.value = 0
        }
      } finally {
        loading.value = false
      }
    }

    const changeNumber = () => {
      cancelWhatsApp()
      step.value = 'phone'
      error.value = ''
      debugOtp.value = ''
    }

    const close = () => {
      cancelWhatsApp()
      store.commit('user/setLoginModal', false)
      emit('close')
    }

    const onKey = (e) => {
      if (e.key === 'Escape') close()
    }

    onMounted(async () => {
      document.addEventListener('keydown', onKey)
      document.addEventListener('visibilitychange', onVisible)
      if (pending) {
        waitForMessage(pending)
        checkMessage()
      }
      try {
        whatsappOffered.value = !!(await getLoginOptions()).whatsapp_verify
      } catch (e) {
        // The code login still works without it.
      }
    })
    onUnmounted(() => {
      clearInterval(timer)
      stopPolling()
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('visibilitychange', onVisible)
    })

    return {
      step, titles, country, isIndian, mobile, code, codeLength, error, loading, debugOtp, channel, resendIn, codeInput,
      showCountryDropdown, countrySearch, filteredCountries, selectCountry,
      requestCode, confirmCode, changeNumber, close,
      whatsappOffered, wa, waLinks, waTarget, waLoading, waExpired, startWhatsApp
    }
  }
}
</script>

<style scoped>
.otp-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  z-index: 2000;
}
.otp-card {
  position: relative;
  background: #fff;
  border-radius: 16px;
  width: 100%;
  max-width: 26rem;
  padding: 1.75rem 1.5rem 1.5rem;
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.18);
}
.otp-close {
  position: absolute;
  top: 0.75rem;
  right: 0.75rem;
  width: 2rem;
  height: 2rem;
  border-radius: 999px;
  color: #64748b;
}
.otp-close:hover { background: #f1f5f9; }
.otp-badge {
  width: 3rem;
  height: 3rem;
  border-radius: 999px;
  background: #e8f9ee;
  color: #25d366;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.5rem;
  margin-bottom: 0.75rem;
}
.otp-title { font-size: 1.35rem; font-weight: 700; color: #0f172a; margin-bottom: 0.35rem; }
.otp-sub { color: #475569; font-size: 0.9rem; margin-bottom: 1.25rem; }
.otp-link { color: #2563eb; font-weight: 600; margin-left: 0.25rem; }
.otp-link:disabled { opacity: 0.6; }
.otp-error { overflow-wrap: anywhere; margin-top: 0.5rem; color: #dc2626; font-size: 0.875rem; }
.otp-notice { margin-top: 1.25rem; color: #92400e; background: #fef3c7; font-size: 0.875rem; padding: 0.65rem 0.8rem; border-radius: 10px; }
.otp-debug { margin-top: 0.5rem; color: #92400e; background: #fef3c7; font-size: 0.8rem; padding: 0.35rem 0.5rem; border-radius: 6px; }
.otp-primary {
  margin-top: 1.25rem;
  width: 100%;
  background: #25d366;
  color: #fff;
  font-weight: 600;
  padding: 0.75rem 1rem;
  border-radius: 10px;
  transition: background 0.2s;
}
.otp-primary:hover:not(:disabled) { background: #1ebe5b; }
.otp-primary:disabled { opacity: 0.6; cursor: not-allowed; }
.otp-secondary {
  width: 100%;
  border: 1.5px solid #25d366;
  color: #128c4a;
  background: #fff;
  font-weight: 600;
  padding: 0.7rem 1rem;
  border-radius: 10px;
  transition: background 0.2s;
}
.otp-secondary:hover:not(:disabled) { background: #f0fdf4; }
.otp-secondary:disabled { opacity: 0.6; cursor: not-allowed; }
.otp-button-link { display: block; text-align: center; }
.otp-button-link + .otp-button-link { margin-top: 0.6rem; }
.otp-or { display: flex; align-items: center; gap: 0.75rem; margin: 0.9rem 0; color: #64748b; font-size: 0.8rem; }
.otp-or::before, .otp-or::after { content: ''; flex: 1; border-top: 1px solid #e2e8f0; }
.otp-message { background: #e8f9ee; color: #0f172a; border-radius: 10px; padding: 0.75rem 0.9rem; font-size: 0.95rem; overflow-wrap: anywhere; }
.otp-waiting { margin-top: 1rem; text-align: center; color: #475569; font-size: 0.9rem; }
.otp-help { margin-top: 0.75rem; text-align: center; color: #64748b; font-size: 0.8rem; }
.otp-code-input { font-size: 1.5rem; letter-spacing: 0.5em; text-align: center; padding: 0.65rem 1rem; }
.otp-resend { margin-top: 0.85rem; text-align: center; font-size: 0.85rem; color: #64748b; }
</style>
