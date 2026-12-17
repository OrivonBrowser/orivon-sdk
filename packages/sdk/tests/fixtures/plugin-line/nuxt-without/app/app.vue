<script setup lang="ts">
import os from 'node:os'

const platform = os.platform()
</script>

<template>
  <p>Running on {{ platform }}.</p>
</template>
