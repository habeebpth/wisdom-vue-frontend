<template>
  <main class="login-link">
    <div class="login-card" aria-live="polite">
      <template v-if="state === 'loading'">
        <div class="login-spinner" aria-hidden="true"></div>
        <h1>Opening your account…</h1>
      </template>
      <template v-else-if="state === 'offline'">
        <h1>Could not connect</h1>
        <p>Please check your internet connection and try again.</p>
        <button type="button" @click="open">Try again</button>
      </template>
      <template v-else>
        <h1>This link has expired</h1>
        <p>Please verify your number again to open your account.</p>
        <button type="button" @click="verifyAgain">Verify my number</button>
      </template>
    </div>
  </main>
</template>

<script>
import { ref, watch, onMounted } from 'vue'
import { useStore } from 'vuex'
import { useRoute, useRouter } from 'vue-router'
import { openLoginLink } from '@/utils/api'
import { saveUserInfo } from '@/utils/localStorage'
import { clearPendingWhatsApp } from '@/utils/pendingWhatsApp'

export default {
  name: 'LoginLink',
  setup() {
    const store = useStore()
    const route = useRoute()
    const router = useRouter()
    const state = ref('loading')
    const open = async () => {
      const token = route.hash.slice(1)
      if (!token) {
        state.value = 'expired'
        return
      }
      state.value = 'loading'
      try {
        const data = await openLoginLink(token)
        const userData = { name: (data.user && data.user.name) || 'Donor', mobile: data.mobile }
        saveUserInfo(userData)
        // The page that asked for the message may still be waiting for it in this browser.
        clearPendingWhatsApp()
        // A fresh load: a route change this early can get stuck in the page transition. replace()
        // keeps the token out of the history.
        window.location.replace('/')
      } catch (e) {
        const status = e.response && e.response.status
        state.value = status === 410 || status === 422 ? 'expired' : 'offline'
      }
    }

    const verifyAgain = async () => {
      await router.replace('/')
      store.commit('user/setLoginModal', true)
    }

    onMounted(open)
    // Another link opened in this same tab only changes the part after the #.
    watch(() => route.hash, (hash) => { if (hash) open() })

    return { state, open, verifyAgain }
  }
}
</script>

<style scoped>
.login-link {
  display: flex;
  justify-content: center;
  padding: 64px 16px;
}

.login-card {
  width: 100%;
  max-width: 400px;
  padding: 32px 24px;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
  text-align: center;
}

.login-card h1 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
}

.login-card p {
  margin: 8px 0 0;
  font-size: 14px;
  color: #4b5563;
}

.login-card button {
  width: 100%;
  margin-top: 20px;
  padding: 12px;
  border: 0;
  border-radius: 8px;
  background: #15803d;
  color: #fff;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.login-spinner {
  width: 32px;
  height: 32px;
  margin: 0 auto 16px;
  border: 3px solid #dcfce7;
  border-top-color: #15803d;
  border-radius: 50%;
  animation: login-spin 0.8s linear infinite;
}

@keyframes login-spin {
  to { transform: rotate(360deg); }
}
</style>
