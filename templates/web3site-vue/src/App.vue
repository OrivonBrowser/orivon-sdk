<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

const now = ref(new Date())

// What onMounted opens, onUnmounted closes. A timer, a server or a socket is held in a plain variable (or a shallowRef),
// never in ref or reactive: Vue wraps what they hold in a proxy, deep down, and a socket behind a proxy can break
let timer: ReturnType<typeof setInterval> | undefined

onMounted(() => {
  timer = setInterval(() => {
    now.value = new Date()
  }, 1000)
})

onUnmounted(() => {
  clearInterval(timer)
})
</script>

<template>
  <main>
    <h1>Web3site</h1>
    <p>This page is the App component in src/. Replace it with yours.</p>
    <p>{{ now.toLocaleTimeString() }}</p>
  </main>
</template>
