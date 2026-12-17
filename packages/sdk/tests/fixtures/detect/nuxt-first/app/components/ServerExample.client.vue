<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import http from 'node:http'

const url = ref('')

const server = http.createServer((request, response) => {
  response.end(`Hello from my Web3site. You asked for ${request.url}`)
})

onMounted(() => {
  server.listen(8080, '127.0.0.1', () => {
    url.value = 'http://127.0.0.1:8080'
  })
})

onUnmounted(() => {
  server.close()
})
</script>

<template>
  <p v-if="url">
    Your server is running.
    Open <a :href="url" target="_blank">{{ url }}</a> to see it.
  </p>
  <p v-else>Starting the server…</p>
</template>
