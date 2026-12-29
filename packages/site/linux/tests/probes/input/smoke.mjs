import { session, sleep, xdo } from './drive.mjs'

await session({ program: process.argv[2], out: process.argv[3], args: ['--shape', '4', '--relative'] }, async (t) => {
  console.log(await t.screenAt())
  console.log(xdo('getmouselocation'))
  await t.page.mouse.click(400, 300)
  await t.page.keyboard.press('a')
  await sleep(500)
  console.log('PLAYWRIGHT', t.lines())
  const at = await t.screenAt()
  xdo('mousemove', String(at.x + 420), String(at.y + 320))
  xdo('click', '1'); xdo('key', '38'); xdo('click', '4')
  await sleep(1000)
  console.log('XDO', t.lines())
  await t.shot('smoke')
})
