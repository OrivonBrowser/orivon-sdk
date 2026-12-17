<script setup lang="ts">
import { readFileSync } from 'node:fs'

const notes = readFileSync('notes.txt', 'utf8')
</script>

<template>
  <pre>{{ notes }}</pre>
</template>
