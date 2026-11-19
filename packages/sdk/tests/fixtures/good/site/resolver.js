// The hidden page of the integration: it answers the names code through the channel the browser hands it.
window.orivonIntegration?.provide?.('NAMES_0_1', {
  async resolve (name) {
    return { owner: null, kind: 'https', note: name }
  }
})
