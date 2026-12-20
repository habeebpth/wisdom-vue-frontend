<template>
  <div class="qd-page">
    <div class="qd-card">
      <!-- Success -->
      <div v-if="result === 'success'" class="qd-done">
        <div class="qd-done-icon"><i class="fas fa-check"></i></div>
        <h1 class="qd-title">Thank you{{ receiptName ? `, ${receiptName}` : '' }}!</h1>
        <p class="qd-sub">Your donation of <strong>₹{{ formatAmount(paidAmount) }}</strong> was received.</p>
        <p v-if="receiptNo" class="qd-ref">Receipt No: {{ receiptNo }}</p>
        <p v-if="transactionId" class="qd-ref">Reference: {{ transactionId }}</p>
        <div v-if="transactionId" class="qd-done-actions">
          <button type="button" class="qd-secondary" @click="downloadReceipt" :disabled="!!receiptBusy">
            <i :class="receiptBusy === 'download' ? 'fas fa-spinner fa-spin' : 'fas fa-download'"></i> Download receipt
          </button>
          <button type="button" class="qd-secondary" @click="shareReceipt" :disabled="!!receiptBusy">
            <i :class="receiptBusy === 'share' ? 'fas fa-spinner fa-spin' : 'fas fa-share-alt'"></i> Share
          </button>
        </div>
        <p v-if="receiptError" class="qd-error">{{ receiptError }}</p>
        <button type="button" class="qd-primary qd-again" @click="reset">Donate again</button>
      </div>

      <!-- Form -->
      <form v-else @submit.prevent="donate" novalidate>
        <div class="qd-head">
          <img src="/images/wisdom_logo.jpg" alt="" class="qd-logo" />
          <div>
            <h1 class="qd-title">Donate to Wisdom House</h1>
            <p class="qd-sub">Quick and secure. No login needed.</p>
          </div>
        </div>

        <label for="qd-name" class="qd-label">Name <span class="qd-hint">(printed on the receipt)</span></label>
        <input id="qd-name" v-model.trim="form.name" type="text" autocomplete="name" class="qd-input"
          placeholder="Your name (optional if you have donated before)" />
        <p v-if="errors.name" class="qd-error">{{ errors.name }}</p>

        <label for="qd-mobile" class="qd-label">Phone number</label>
        <div class="flex">
          <div class="relative">
            <button type="button" @click="showCountryDropdown = !showCountryDropdown"
              class="flex items-center h-full px-3 border border-r-0 border-gray-300 rounded-l-lg bg-gray-50 text-sm">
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
          <input id="qd-mobile" v-model.trim="form.mobile" type="tel" inputmode="numeric" autocomplete="tel-national"
            class="qd-input rounded-l-none flex-1" placeholder="Mobile number" />
        </div>
        <p v-if="errors.mobile" class="qd-error">{{ errors.mobile }}</p>

        <span class="qd-label">Amount</span>
        <div class="qd-presets" role="group" aria-label="Choose an amount">
          <button v-for="amount in presets" :key="amount" type="button"
            :class="['qd-chip', { active: Number(form.amount) === amount }]"
            :aria-pressed="Number(form.amount) === amount" @click="form.amount = amount">
            ₹{{ formatAmount(amount) }}
          </button>
        </div>
        <div class="qd-amount">
          <span class="qd-rupee">₹</span>
          <input id="qd-amount" v-model="form.amount" type="number" inputmode="numeric" min="1" step="1"
            class="qd-input qd-amount-input" placeholder="Enter amount" aria-label="Amount in rupees" />
        </div>
        <p v-if="errors.amount" class="qd-error">{{ errors.amount }}</p>

        <p v-if="errors.payment" class="qd-error qd-error-box">{{ errors.payment }}</p>

        <button type="submit" class="qd-primary qd-submit" :disabled="processing">
          <i v-if="processing" class="fas fa-spinner fa-spin mr-2"></i>
          Donate{{ validAmount ? ' ₹' + formatAmount(form.amount) : '' }}
        </button>
        <p class="qd-secure"><i class="fas fa-lock"></i> Payments secured by Razorpay</p>
      </form>
    </div>
  </div>
</template>

<script>
import { reactive, ref, computed, onMounted, onUnmounted } from 'vue'
import { useStore } from 'vuex'
import { createRazorpayOrder, verifyPayment, fetchReceiptFile } from '@/utils/api'
import {
  validateMobileNumber,
  searchCountries,
  parseStoredMobileForDisplay,
  formatMobileForDatabase
} from '@/utils/mobileValidation'

export default {
  name: 'QuickDonate',
  setup() {
    const store = useStore()
    const presets = [500, 1000, 5000, 10000]

    // Prefill from earlier visits, if any; the page works without them.
    const stored = parseStoredMobileForDisplay(store.state.user.mobile)
    const country = ref(stored.country)
    const form = reactive({
      name: store.state.user.name || '',
      mobile: stored.mobileNumber || '',
      amount: ''
    })
    const errors = reactive({ name: '', mobile: '', amount: '', payment: '' })

    const processing = ref(false)
    const result = ref('')
    const transactionId = ref('')
    const paidAmount = ref(0)
    const receiptNo = ref('')
    const receiptName = ref('')
    const receiptUrl = ref('')
    const paidAt = ref(null)
    const receiptBusy = ref('') // '', 'download' or 'share'
    const receiptError = ref('')

    const showCountryDropdown = ref(false)
    const countrySearch = ref('')
    const filteredCountries = computed(() => searchCountries(countrySearch.value))
    const selectCountry = (c) => {
      country.value = c
      showCountryDropdown.value = false
      countrySearch.value = ''
    }

    const validAmount = computed(() => Number(form.amount) >= 1)

    const formatAmount = (amount) =>
      new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(Number(amount) || 0)

    const validate = () => {
      // Optional: a number we already know uses the name saved with it. The server asks for a
      // name only when the number is new.
      errors.name = ''
      errors.mobile = validateMobileNumber(form.mobile, country.value, 'Phone') || ''
      errors.amount = validAmount.value ? '' : 'Please choose or enter an amount'
      return !errors.name && !errors.mobile && !errors.amount
    }

    const donate = async () => {
      errors.payment = ''
      if (!validate()) return
      if (!window.Razorpay) {
        errors.payment = 'Payment could not load. Please check your connection and refresh the page.'
        return
      }

      processing.value = true
      const amount = Math.round(Number(form.amount) * 100) / 100
      // "+91-9876543210": the server links this to any offer or donation made with the same number.
      const fullMobile = formatMobileForDatabase(form.mobile, country.value)

      try {
        // The typed name goes on this donation's receipt, even if the number is saved under another name.
        const order = await createRazorpayOrder({
          amount, name: form.name, custom_receipt_name: form.name, mobile: fullMobile
        })

        const razorpay = new window.Razorpay({
          key: import.meta.env.VITE_RAZORPAY_KEY_ID,
          amount: amount * 100,
          currency: 'INR',
          name: 'Wisdom House',
          description: 'Donation to Wisdom House',
          order_id: order.orderId,
          prefill: { name: form.name, contact: `+${country.value.code}${form.mobile.replace(/\D/g, '')}` },
          theme: { color: '#4A90E2' },
          handler: (response) => confirmPayment(response, amount),
          modal: { ondismiss: () => { processing.value = false } }
        })
        razorpay.on('payment.failed', () => {
          errors.payment = 'The payment did not go through. You have not been charged; please try again.'
          processing.value = false
        })
        razorpay.open()
      } catch (e) {
        processing.value = false
        const message = e.response && e.response.data && e.response.data.message
        // A new number needs a name: show it under the name field.
        if (e.response && e.response.status === 422 && /name/i.test(message || '')) {
          errors.name = message
          return
        }
        errors.payment = message || 'Could not start the payment. Please try again.'
      }
    }

    const confirmPayment = async (response, amount) => {
      try {
        const verified = await verifyPayment({
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_order_id: response.razorpay_order_id,
          razorpay_signature: response.razorpay_signature
        })
        if (!verified.success) throw new Error('verification failed')
        transactionId.value = verified.transactionId || ''
        receiptNo.value = verified.receiptNo || ''
        receiptName.value = verified.receiptName || form.name
        receiptUrl.value = verified.receiptUrl || ''
        paidAt.value = verified.date ? new Date(verified.date) : new Date()
        paidAmount.value = amount
        result.value = 'success'
        if (transactionId.value) prefetchReceipt()
      } catch (e) {
        errors.payment = 'We could not confirm your payment yet. If money was deducted, it will be ' +
          'confirmed automatically shortly. Please contact support if it is not.'
      } finally {
        processing.value = false
      }
    }

    const receiptFileName = () =>
      `Wisdom-House-receipt-${receiptNo.value || transactionId.value}.pdf`

    // The receipt PDF is fetched once, as soon as the thank-you screen shows, and reused for
    // download and share. Phones only open the share sheet right after a tap, so it must be ready.
    let receiptFile = null
    let receiptRequest = null
    const getReceiptFile = () => {
      if (!receiptRequest) {
        receiptRequest = fetchReceiptFile(transactionId.value, receiptFileName())
          .then((file) => { receiptFile = file; return file })
          .catch((e) => { receiptRequest = null; throw e })
      }
      return receiptRequest
    }
    const prefetchReceipt = () => { getReceiptFile().catch(() => {}) }

    const downloadReceipt = async () => {
      receiptBusy.value = 'download'
      receiptError.value = ''
      try {
        const file = await getReceiptFile()
        const url = URL.createObjectURL(file)
        const link = document.createElement('a')
        link.href = url
        link.download = file.name
        document.body.appendChild(link)
        link.click()
        link.remove()
        setTimeout(() => URL.revokeObjectURL(url), 10000)
      } catch (e) {
        receiptError.value = 'The receipt could not be downloaded right now. Please try again in a moment.'
      } finally {
        receiptBusy.value = ''
      }
    }

    const shareMessage = (withLink) => {
      const date = (paidAt.value || new Date()).toLocaleDateString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric'
      })
      const lines = [
        `Alhamdulillah, I have donated ₹${formatAmount(paidAmount.value)} to Wisdom House.`,
        '',
        `Name: ${receiptName.value || form.name}`,
        `Amount: ₹${formatAmount(paidAmount.value)}`
      ]
      if (receiptNo.value) lines.push(`Receipt No: ${receiptNo.value}`)
      lines.push(`Transaction ID: ${transactionId.value}`, `Date: ${date}`)
      if (withLink && receiptUrl.value) lines.push('', `Receipt: ${receiptUrl.value}`)
      lines.push('', `You can donate too: ${window.location.origin}/donate-now`)
      return lines.join('\n')
    }

    // Phones: the share sheet (WhatsApp, Telegram, email…) with the PDF attached and the message.
    // Where files cannot be shared (most desktops): WhatsApp with the message and the receipt link.
    const shareReceipt = async () => {
      receiptBusy.value = 'share'
      receiptError.value = ''
      try {
        // Use the prefetched file at once; only wait for it if it is not there yet.
        let file = receiptFile
        if (!file) {
          try {
            file = await getReceiptFile()
          } catch (e) {
            file = null // still share the message and link
          }
        }

        if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: 'Wisdom House donation receipt', text: shareMessage(false) })
        } else if (navigator.share) {
          await navigator.share({ title: 'Wisdom House donation receipt', text: shareMessage(true) })
        } else {
          window.open(`https://wa.me/?text=${encodeURIComponent(shareMessage(true))}`, '_blank', 'noopener')
        }
      } catch (e) {
        if (e && e.name === 'NotAllowedError') {
          // The browser refused the share sheet (it took too long after the tap): use WhatsApp instead.
          window.open(`https://wa.me/?text=${encodeURIComponent(shareMessage(true))}`, '_blank', 'noopener')
        } else if (e && e.name !== 'AbortError') {
          // AbortError is the user closing the share sheet, not a failure.
          receiptError.value = 'Sharing did not work on this device. Please download the receipt and share it.'
        }
      } finally {
        receiptBusy.value = ''
      }
    }

    const reset = () => {
      result.value = ''
      transactionId.value = ''
      receiptNo.value = ''
      receiptUrl.value = ''
      receiptError.value = ''
      receiptFile = null
      receiptRequest = null
      form.amount = ''
    }

    const closeDropdown = (e) => {
      if (!e.target.closest('.relative')) showCountryDropdown.value = false
    }
    onMounted(() => document.addEventListener('click', closeDropdown))
    onUnmounted(() => document.removeEventListener('click', closeDropdown))

    return {
      presets, country, form, errors, processing, result, transactionId, paidAmount,
      receiptNo, receiptName, receiptBusy, receiptError, shareReceipt,
      showCountryDropdown, countrySearch, filteredCountries, selectCountry,
      validAmount, formatAmount, donate, downloadReceipt, reset
    }
  }
}
</script>

<style scoped>
.qd-page {
  min-height: calc(100vh - 4rem);
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: 2rem 1rem 3rem;
  background: #f8fafc;
}
.qd-card {
  width: 100%;
  max-width: 28rem;
  background: #fff;
  border-radius: 18px;
  box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08);
  padding: 1.75rem 1.5rem;
}
.qd-head { display: flex; align-items: center; gap: 0.85rem; margin-bottom: 1.25rem; }
.qd-logo { height: 2.75rem; width: auto; border-radius: 8px; }
.qd-title { font-size: 1.35rem; font-weight: 700; color: #0f172a; line-height: 1.25; }
.qd-sub { color: #64748b; font-size: 0.9rem; margin-top: 0.15rem; }
.qd-hint { font-weight: 400; color: #94a3b8; }
.qd-label { display: block; font-size: 0.85rem; font-weight: 600; color: #334155; margin: 1rem 0 0.4rem; }
.qd-input {
  width: 100%;
  border: 1px solid #d1d5db;
  border-radius: 10px;
  padding: 0.7rem 0.9rem;
  font-size: 1rem;
}
.qd-input:focus { outline: none; border-color: #4a90e2; box-shadow: 0 0 0 3px rgba(74, 144, 226, 0.2); }
.qd-presets { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.5rem; }
.qd-chip {
  border: 1.5px solid #d1d5db;
  border-radius: 10px;
  padding: 0.6rem 0.25rem;
  font-weight: 600;
  font-size: 0.95rem;
  color: #334155;
  background: #fff;
  transition: all 0.15s;
}
.qd-chip:hover { border-color: #4a90e2; }
.qd-chip.active { border-color: #4a90e2; background: #eff6ff; color: #1d4ed8; }
.qd-amount { position: relative; margin-top: 0.6rem; }
.qd-rupee { position: absolute; left: 0.9rem; top: 50%; transform: translateY(-50%); color: #64748b; font-weight: 600; }
.qd-amount-input { padding-left: 2rem; font-weight: 600; }
.qd-error { color: #dc2626; font-size: 0.85rem; margin-top: 0.35rem; }
.qd-error-box { background: #fef2f2; border-radius: 8px; padding: 0.6rem 0.75rem; margin-top: 1rem; }
.qd-primary {
  background: #4a90e2;
  color: #fff;
  font-weight: 600;
  border-radius: 12px;
  padding: 0.8rem 1.25rem;
  transition: background 0.2s;
}
.qd-primary:hover:not(:disabled) { background: #3072c4; }
.qd-primary:disabled { opacity: 0.6; cursor: not-allowed; }
.qd-submit { width: 100%; margin-top: 1.5rem; font-size: 1.05rem; }
.qd-secondary {
  border: 1.5px solid #cbd5e1;
  border-radius: 12px;
  padding: 0.8rem 1.25rem;
  font-weight: 600;
  color: #334155;
}
.qd-secure { text-align: center; color: #94a3b8; font-size: 0.8rem; margin-top: 0.75rem; }
.qd-done { text-align: center; padding: 1rem 0; }
.qd-done-icon {
  width: 4rem;
  height: 4rem;
  border-radius: 999px;
  background: #dcfce7;
  color: #16a34a;
  font-size: 1.75rem;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 1rem;
}
.qd-ref { color: #64748b; font-size: 0.85rem; margin-top: 0.5rem; }
.qd-done-actions { display: flex; flex-wrap: wrap; gap: 0.75rem; justify-content: center; margin-top: 1.5rem; }
.qd-again { display: block; margin: 1.25rem auto 0; }
</style>
