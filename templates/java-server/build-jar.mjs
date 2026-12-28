// Compiles src/ into app.jar with the JDK on your machine (JAVA_HOME, or javac on PATH). No Maven is needed; `mvn package`
// makes the same app.jar.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const tool = (name) => {
  const home = process.env.JAVA_HOME
  return home !== undefined && existsSync(join(home, 'bin')) ? join(home, 'bin', name) : name
}

function run (name, args) {
  try {
    execFileSync(tool(name), args, { stdio: 'inherit' })
  } catch (error) {
    if (error.code === 'ENOENT') console.error(`${name} is not there: install a JDK (17 or newer), or set JAVA_HOME to one.`)
    process.exit(1)
  }
}

rmSync('build', { recursive: true, force: true })
run('javac', ['--release', '17', '-d', 'build', ...readdirSync('src').filter((file) => file.endsWith('.java')).map((file) => join('src', file))])
run('jar', ['--create', '--file', 'app.jar', '--main-class', 'Main', '-C', 'build', '.'])
console.log('app.jar')
