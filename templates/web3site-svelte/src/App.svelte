<script lang="ts">
  import { onMount } from 'svelte'

  let now = $state(new Date())

  // What onMount opens, the function it returns closes: a timer here, a server or a socket in your own components
  onMount(() => {
    const timer = setInterval(() => {
      now = new Date()
    }, 1000)

    return () => clearInterval(timer)
  })
</script>

<main>
  <h1>Web3site</h1>
  <p>This page is the App component in src/. Replace it with yours.</p>
  <p>{now.toLocaleTimeString()}</p>
</main>
