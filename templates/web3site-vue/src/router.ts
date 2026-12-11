import { createRouter, createWebHashHistory } from 'vue-router'
import App from './App.vue'

// Routes live after the # (/#/inbox/42), so a route opens the same way in Orivon, on a static host and through a gateway
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: App },
  ],
})
