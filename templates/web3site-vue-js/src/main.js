import { createApp } from 'vue'
import { RouterView } from 'vue-router'
import { router } from './router.js'

createApp(RouterView).use(router).mount('#app')
