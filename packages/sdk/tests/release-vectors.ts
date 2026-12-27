// Records Kubo 0.43.1 wrote for throwaway keys made for this test, and the files `ipfs key export` wrote for those keys.
// `ipfs name inspect --verify` accepts both records.

// `--lifetime=8760h --ttl=5m --sequence=7`
export const VECTOR = {
  name: 'k51qzi5uqu5dgh3vf75s4r3b1tmvxytqag9c97dmnqy75fs1vlne9ovykd6tuy',
  keyFile: 'CAESQD3Huwe5KhRAWD+U8NOe5e4jWM3/CnpF5bXo/SMDpJeNC7j8WHV75dNy17lY0Gko/PmeOX7xhd3UNoCBqs2suao=',
  record:
  'CkEvaXBmcy9iYWZrcmVpY3lzZzIza2l3djM0ZWcyZDdxd2VpcHh3b3NkbzJweTRsZHY0Mm5iYXVndWx1ZW41djZhbRJAcm/EPYgU' +
  'MKsuxsyN6bd9vWq+mU74JMutSvN/PEhPfmQRju8UXAX1Mp+cBvtNuoyPhmmKS/vIdVqb6m9Jp7+uDRgAIh0yMDI3LTEwLTI2VDIx' +
  'OjExOjMyLjA4NDcwMzI3WigHMIDwksvdCEJAfo7aMbV5k4Yt+jQxvMa35f7kEz0oyJqn9UtkFD0Q13sat2M+4wDcCREOkaj3+sip' +
  'xqKrdQDNWR2AEM4f3szFBEqXAaVjVFRMGwAAAEXZZLgAZVZhbHVlWEEvaXBmcy9iYWZrcmVpY3lzZzIza2l3djM0ZWcyZDdxd2Vp' +
  'cHh3b3NkbzJweTRsZHY0Mm5iYXVndWx1ZW41djZhbWhTZXF1ZW5jZQdoVmFsaWRpdHlYHTIwMjctMTAtMjZUMjE6MTE6MzIuMDg0' +
  'NzAzMjdabFZhbGlkaXR5VHlwZQA=',
  value: '/ipfs/bafkreicysg23kiwv34eg2d7qweipxwosdo2py4ldv42nbauguluen5v6am',
  sequence: 7,
  validity: '2027-10-26T21:11:32.08470327Z',
  ttlMs: 300_000
}

// `--lifetime=48h --ttl=1h`, a path below the CID, no `--sequence`
export const VECTOR_PATH = {
  name: 'k51qzi5uqu5dj62xvfnp4n0msn0c139y2i865g2uoyrfcpfdje725ljlg6y7i7',
  keyFile: 'CAESQOku7FLiEpZPpBuSr/dSZbDbDEk4gyRILm86oNd2Ik3fd8zuIOFnOxzEfVIA7SsbAlG/yhN2ta9iZe9bcDNwcH8=',
  record:
  'ClEvaXBmcy9iYWZrcmVpY3lzZzIza2l3djM0ZWcyZDdxd2VpcHh3b3NkbzJweTRsZHY0Mm5iYXVndWx1ZW41djZhbS93aWtpL2lu' +
  'ZGV4Lmh0bWwSQOBxgfzXzxoqDxtOd5KLJgj/p9qt21xYJYRF9t7PwFOh+szqApfAQXFtTXpCFtALzVqQUxK6dTZH3X0soBrM8QEY' +
  'ACIeMjAyNi0xMC0yOFQyMToxMzowMS4yODgxODIxOThaKAAwgMDiheNoQkBDMv7yD20KjvFdKn2FJd+6Hfet8lQu/ibTJpf3uOK6' +
  'W6mmnRm4hzt33NSK9T/1b/ql0R1Ueg4oe4qkKZouxOkASqgBpWNUVEwbAAADRjC4oABlVmFsdWVYUS9pcGZzL2JhZmtyZWljeXNn' +
  'MjNraXd2MzRlZzJkN3F3ZWlweHdvc2RvMnB5NGxkdjQybmJhdWd1bHVlbjV2NmFtL3dpa2kvaW5kZXguaHRtbGhTZXF1ZW5jZQBo' +
  'VmFsaWRpdHlYHjIwMjYtMTAtMjhUMjE6MTM6MDEuMjg4MTgyMTk4WmxWYWxpZGl0eVR5cGUA',
  value: '/ipfs/bafkreicysg23kiwv34eg2d7qweipxwosdo2py4ldv42nbauguluen5v6am/wiki/index.html',
  sequence: 0,
  validity: '2026-10-28T21:13:01.288182198Z',
  ttlMs: 3_600_000
}
